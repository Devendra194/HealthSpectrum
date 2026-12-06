"""Argon2id password hashing, JWT access tokens, opaque-token hashing."""
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from core.config import settings

_hasher = PasswordHash((Argon2Hasher(),))  # argon2-cffi default type is Argon2id


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _hasher.verify(password, password_hash)
    except Exception:  # noqa: BLE001 malformed hash
        return False


# Equalises timing when the email does not exist (prevents user enumeration).
DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


def create_access_token(user_id: uuid.UUID, role: str, session_family: uuid.UUID) -> tuple[str, int]:
    now = datetime.now(timezone.utc)
    ttl = settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60
    payload = {
        "sub": str(user_id),
        "role": role,
        "sid": str(session_family),
        "iat": now.timestamp(),
        "exp": now + timedelta(seconds=ttl),
        "type": "access",
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM), ttl


def decode_access_token(token: str) -> dict:
    """Raises jwt.PyJWTError on any invalid/expired token."""
    payload = jwt.decode(
        token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM],
        options={"require": ["sub", "exp", "iat", "sid"]},
    )
    if payload.get("type") != "access":
        raise jwt.InvalidTokenError("wrong token type")
    return payload


def new_opaque_token() -> tuple[str, str]:
    """Returns (raw token for the client/email link, sha256 hash stored in the database)."""
    raw = secrets.token_urlsafe(48)
    return raw, hash_token(raw)


def hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()
