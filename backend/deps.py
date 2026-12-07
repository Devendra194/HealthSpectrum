"""Auth dependencies: resolve the user from the Bearer access token and enforce role/status per request."""
import uuid
from datetime import datetime, timezone

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from core.database import get_db
from core.security import decode_access_token
from models import AccountStatus, RefreshSession, User, UserRole, VerificationStatus

bearer = HTTPBearer(auto_error=False)
UNAUTHORIZED = HTTPException(status_code=401, detail="Not authenticated", headers={"WWW-Authenticate": "Bearer"})


async def get_current_user(
    request: Request,
    creds: HTTPAuthorizationCredentials | None = Depends(bearer),
    db=Depends(get_db),
) -> User:
    if creds is None or creds.scheme.lower() != "bearer":
        raise UNAUTHORIZED
    try:
        payload = decode_access_token(creds.credentials)
        user_id, family = str(uuid.UUID(payload["sub"])), str(uuid.UUID(payload["sid"]))
    except (jwt.PyJWTError, ValueError):
        raise UNAUTHORIZED

    now = datetime.now(timezone.utc)
    live = await RefreshSession.col(db).find_one(
        {"family_id": family, "user_id": user_id, "revoked_at": None, "expires_at": {"$gt": now}}, {"_id": 1}
    )
    if not live:  # logged out, rotated-away family revoked, or expired
        raise UNAUTHORIZED
    user = await User.get(db, user_id)
    if user is None:
        raise UNAUTHORIZED
    if user.tokens_valid_after and user.tokens_valid_after.timestamp() > float(payload["iat"]):
        raise UNAUTHORIZED
    if user.account_status != AccountStatus.active:
        raise HTTPException(status_code=403, detail={"code": "account_suspended", "message": "This account is not active."})
    request.state.session_family = family
    return user


def require_role(*roles: UserRole):
    """Deny-by-default role gate; the role is read from the database on every request, never from the client."""
    async def _checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You do not have access to this resource")
        return user

    return _checker


require_admin = require_role(UserRole.admin)
require_doctor = require_role(UserRole.doctor)
require_patient = require_role(UserRole.patient)


async def require_verified_doctor(user: User = Depends(require_doctor)) -> User:
    if user.doctor is None or user.doctor.verification_status != VerificationStatus.verified:
        raise HTTPException(
            status_code=403,
            detail={"code": "doctor_not_verified", "message": "Your doctor account must be verified before you can access clinical data."},
        )
    return user
