"""Password hashing (bcrypt) and JWT access tokens."""
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from core.config import settings


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


# Used to equalise timing when the email does not exist (prevents user enumeration).
DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


def create_access_token(
    user_id: str, role: str, remember_me: bool, lifetime_minutes: int | None = None
) -> tuple[str, datetime, int | None]:
    """Returns (token, expires_at, cookie_max_age). max_age None => browser-session cookie."""
    now = datetime.now(timezone.utc)
    if lifetime_minutes is not None:  # admin sessions use their configured timeout
        lifetime = timedelta(minutes=lifetime_minutes)
        max_age = None
    elif remember_me:
        lifetime = timedelta(days=settings.REMEMBER_ME_EXPIRE_DAYS)
        max_age: int | None = int(lifetime.total_seconds())
    else:
        lifetime = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
        max_age = None
    expires_at = now + lifetime
    payload = {
        "sub": user_id,
        "role": role,
        "jti": uuid.uuid4().hex,
        "iat": now.timestamp(),  # float: sub-second precision for revocation cutoffs
        "exp": expires_at,
        "type": "access",
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM), expires_at, max_age


def decode_access_token(token: str) -> dict:
    """Raises jwt.PyJWTError on any invalid/expired token."""
    payload = jwt.decode(
        token,
        settings.JWT_SECRET,
        algorithms=[settings.JWT_ALGORITHM],
        options={"require": ["sub", "exp", "iat", "jti"]},
    )
    if payload.get("type") != "access":
        raise jwt.InvalidTokenError("wrong token type")
    return payload


def new_reset_token() -> tuple[str, str]:
    """Returns (raw_token for the email link, sha256 hash stored in the database)."""
    raw = secrets.token_urlsafe(32)
    return raw, hash_reset_token(raw)


def hash_reset_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()
