"""Session lifecycle: refresh-token issuance, rotation with reuse detection, revocation, cookies."""
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, Request, Response, status

from core.config import settings
from core.security import create_access_token, hash_token, new_opaque_token
from models import PasswordResetToken, RefreshSession, User, UserRole

REFRESH_PATH = "/api/auth"
SESSION_EXPIRED = "Session expired. Please sign in again."


def _set_cookies(response: Response, refresh_raw: str, max_age: int | None) -> None:
    common = {"secure": settings.COOKIE_SECURE, "samesite": "strict", "max_age": max_age}
    response.set_cookie(settings.REFRESH_COOKIE, refresh_raw, httponly=True, path=REFRESH_PATH, **common)
    # Double-submit CSRF token: readable by JS, echoed in X-CSRF-Token on refresh/logout.
    response.set_cookie(settings.CSRF_COOKIE, secrets.token_urlsafe(24), httponly=False, path="/", **common)


def clear_cookies(response: Response) -> None:
    response.delete_cookie(settings.REFRESH_COOKIE, path=REFRESH_PATH, secure=settings.COOKIE_SECURE, httponly=True, samesite="strict")
    response.delete_cookie(settings.CSRF_COOKIE, path="/", secure=settings.COOKIE_SECURE, samesite="strict")


def check_csrf(request: Request) -> None:
    cookie = request.cookies.get(settings.CSRF_COOKIE)
    header = request.headers.get("x-csrf-token")
    if not cookie or not header or not secrets.compare_digest(cookie, header):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="CSRF validation failed")


def _lifetime(user: User, remember_me: bool) -> tuple[timedelta, bool]:
    if user.role == UserRole.admin:
        return timedelta(hours=settings.ADMIN_SESSION_HOURS), False
    if remember_me:
        return timedelta(days=min(settings.REFRESH_TOKEN_EXPIRE_DAYS, 7)), True
    return timedelta(hours=settings.SESSION_REFRESH_HOURS), False


def _cookie_max_age(expires_at: datetime, persistent: bool) -> int | None:
    if not persistent:
        return None  # browser-session cookie
    return max(0, int((expires_at - datetime.now(timezone.utc)).total_seconds()))


async def start_session(db, user: User, response: Response, remember_me: bool) -> tuple[str, int]:
    """Create a new session family; returns (access_token, expires_in)."""
    lifetime, persistent = _lifetime(user, remember_me)
    raw, token_hash = new_opaque_token()
    family = str(uuid.uuid4())
    expires_at = datetime.now(timezone.utc) + lifetime
    await RefreshSession(user_id=user.id, family_id=family, refresh_token_hash=token_hash,
                         remember_me=persistent, expires_at=expires_at).insert(db)
    _set_cookies(response, raw, _cookie_max_age(expires_at, persistent))
    return create_access_token(user.id, user.role.value, family)


async def rotate_session(db, raw: str, response: Response) -> tuple[User, str, int]:
    now = datetime.now(timezone.utc)
    row = await RefreshSession.find_one(db, {"refresh_token_hash": hash_token(raw)})
    if row is None:
        raise HTTPException(status_code=401, detail=SESSION_EXPIRED)
    if row.revoked_at is not None:
        # Reuse of a rotated token: assume theft and kill the whole family.
        await revoke_family(db, row.family_id)
        raise HTTPException(status_code=401, detail=SESSION_EXPIRED)
    if row.expires_at <= now:
        raise HTTPException(status_code=401, detail=SESSION_EXPIRED)
    user = await User.get(db, row.user_id)
    if user is None or user.account_status.value != "active":
        await revoke_family(db, row.family_id)
        raise HTTPException(status_code=401, detail=SESSION_EXPIRED)

    # Atomic claim: a concurrent rotation of the same token loses and is treated as reuse.
    claimed = await RefreshSession.col(db).find_one_and_update(
        {"_id": row.id, "revoked_at": None}, {"$set": {"revoked_at": now}})
    if claimed is None:
        await revoke_family(db, row.family_id)
        raise HTTPException(status_code=401, detail=SESSION_EXPIRED)
    new_raw, new_hash = new_opaque_token()
    await RefreshSession(user_id=user.id, family_id=row.family_id, refresh_token_hash=new_hash,
                         remember_me=row.remember_me, expires_at=row.expires_at).insert(db)
    _set_cookies(response, new_raw, _cookie_max_age(row.expires_at, row.remember_me))
    token, ttl = create_access_token(user.id, user.role.value, row.family_id)
    return user, token, ttl


async def revoke_family(db, family_id: str) -> None:
    await RefreshSession.col(db).update_many({"family_id": family_id, "revoked_at": None},
                                             {"$set": {"revoked_at": datetime.now(timezone.utc)}})


async def revoke_all_sessions(db, user: User) -> None:
    now = datetime.now(timezone.utc)
    await RefreshSession.col(db).update_many({"user_id": user.id, "revoked_at": None}, {"$set": {"revoked_at": now}})
    await User.col(db).update_one({"_id": user.id}, {"$set": {"tokens_valid_after": now}})
    user.tokens_valid_after = now


async def family_for_refresh(db, raw: str) -> RefreshSession | None:
    return await RefreshSession.find_one(db, {"refresh_token_hash": hash_token(raw)})


async def issue_reset_link(db, user: User, minutes: int) -> str:
    now = datetime.now(timezone.utc)
    await PasswordResetToken.col(db).update_many({"user_id": user.id, "used_at": None}, {"$set": {"used_at": now}})
    raw, token_hash = new_opaque_token()
    await PasswordResetToken(user_id=user.id, token_hash=token_hash, expires_at=now + timedelta(minutes=minutes)).insert(db)
    return f"{settings.FRONTEND_URL.rstrip('/')}/reset-password?token={raw}"
