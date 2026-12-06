"""Session lifecycle: refresh-token issuance, rotation with reuse detection, revocation, cookies."""
import secrets
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, Request, Response, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from core.security import create_access_token, hash_token, new_opaque_token
from models import PasswordResetToken, RefreshSession, User, UserRole

REFRESH_PATH = "/api/auth"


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


async def start_session(db: AsyncSession, user: User, response: Response, remember_me: bool) -> tuple[str, int]:
    """Create a new session family; returns (access_token, expires_in). Caller commits."""
    lifetime, persistent = _lifetime(user, remember_me)
    raw, token_hash = new_opaque_token()
    family = uuid.uuid4()
    expires_at = datetime.now(timezone.utc) + lifetime
    db.add(RefreshSession(user_id=user.id, family_id=family, refresh_token_hash=token_hash,
                          remember_me=persistent, expires_at=expires_at))
    _set_cookies(response, raw, _cookie_max_age(expires_at, persistent))
    return create_access_token(user.id, user.role.value, family)


async def rotate_session(db: AsyncSession, raw: str, response: Response) -> tuple[User, str, int]:
    now = datetime.now(timezone.utc)
    row = await db.scalar(select(RefreshSession).where(RefreshSession.refresh_token_hash == hash_token(raw)).with_for_update())
    if row is None:
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    if row.revoked_at is not None:
        # Reuse of a rotated token: assume theft and kill the whole family.
        await revoke_family(db, row.family_id)
        await db.commit()
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    if row.expires_at <= now:
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")
    user = await db.get(User, row.user_id)
    if user is None or user.account_status.value != "active":
        await revoke_family(db, row.family_id)
        await db.commit()
        raise HTTPException(status_code=401, detail="Session expired. Please sign in again.")

    row.revoked_at = now
    new_raw, new_hash = new_opaque_token()
    db.add(RefreshSession(user_id=user.id, family_id=row.family_id, refresh_token_hash=new_hash,
                          remember_me=row.remember_me, expires_at=row.expires_at))
    _set_cookies(response, new_raw, _cookie_max_age(row.expires_at, row.remember_me))
    token, ttl = create_access_token(user.id, user.role.value, row.family_id)
    return user, token, ttl


async def revoke_family(db: AsyncSession, family_id: uuid.UUID) -> None:
    await db.execute(update(RefreshSession).where(RefreshSession.family_id == family_id, RefreshSession.revoked_at.is_(None))
                     .values(revoked_at=datetime.now(timezone.utc)))


async def revoke_all_sessions(db: AsyncSession, user: User) -> None:
    now = datetime.now(timezone.utc)
    await db.execute(update(RefreshSession).where(RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None))
                     .values(revoked_at=now))
    user.tokens_valid_after = now


async def family_for_refresh(db: AsyncSession, raw: str) -> RefreshSession | None:
    return await db.scalar(select(RefreshSession).where(RefreshSession.refresh_token_hash == hash_token(raw)))


async def issue_reset_link(db: AsyncSession, user: User, minutes: int) -> str:
    now = datetime.now(timezone.utc)
    await db.execute(update(PasswordResetToken).where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
                     .values(used_at=now))
    raw, token_hash = new_opaque_token()
    db.add(PasswordResetToken(user_id=user.id, token_hash=token_hash, expires_at=now + timedelta(minutes=minutes)))
    return f"{settings.FRONTEND_URL.rstrip('/')}/reset-password?token={raw}"
