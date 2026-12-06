"""Auth dependencies: resolve the current user from the httpOnly JWT cookie and enforce roles."""
import uuid
from datetime import datetime, timezone

import jwt
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from core.database import get_db
from core.security import decode_access_token
from models.user import RevokedToken, User, UserRole

UNAUTHORIZED = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Not authenticated",
    headers={"WWW-Authenticate": "Bearer"},
)


async def get_current_user(request: Request, db: AsyncSession = Depends(get_db)) -> User:
    token = request.cookies.get(settings.COOKIE_NAME)
    if not token:
        raise UNAUTHORIZED
    try:
        payload = decode_access_token(token)
        user_id = uuid.UUID(payload["sub"])
    except (jwt.PyJWTError, ValueError):
        raise UNAUTHORIZED

    if await db.get(RevokedToken, payload["jti"]):
        raise UNAUTHORIZED

    user = await db.get(User, user_id)
    if user is None:
        raise UNAUTHORIZED
    # Tokens issued before the last security-relevant change (password, role, deactivation,
    # "sign out everywhere") are invalid.
    if user.tokens_valid_after is not None:
        cutoff = user.tokens_valid_after.replace(tzinfo=user.tokens_valid_after.tzinfo or timezone.utc)
        if cutoff.timestamp() > float(payload["iat"]):
            raise UNAUTHORIZED
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is not active")
    request.state.token_payload = payload
    return user


def require_role(*roles: UserRole):
    """Deny-by-default role gate; the role is re-read from the database on every request."""
    async def _checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this resource")
        return user

    return _checker


async def cleanup_revoked_tokens(db: AsyncSession) -> None:
    from sqlalchemy import delete

    await db.execute(delete(RevokedToken).where(RevokedToken.expires_at < datetime.now(timezone.utc)))


require_admin = require_role(UserRole.admin)
