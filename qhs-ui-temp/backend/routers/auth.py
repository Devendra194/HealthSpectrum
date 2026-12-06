"""Authentication endpoints: register, login, logout, me, forgot/reset password."""
import logging
import uuid
from datetime import datetime, timezone

import jwt
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from core.database import get_db
from core.rate_limit import forgot_password_requests, login_failures
from core.security import (
    DUMMY_HASH,
    create_access_token,
    decode_access_token,
    hash_password,
    hash_reset_token,
    verify_password,
)
from deps import cleanup_revoked_tokens, get_current_user
from models.user import PasswordResetToken, RevokedToken, User, UserRole, UserSettings, VerificationStatus
from schemas.auth import (
    ForgotPasswordRequest,
    LoginRequest,
    LoginResponse,
    MessageResponse,
    RegisterRequest,
    RegisterResponse,
    ResetPasswordRequest,
    UserOut,
)
from services.accounts import deliver_password_email, issue_password_link, record_audit

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["auth"])

INVALID_CREDENTIALS = "Invalid email or password"
FORGOT_MESSAGE = "If an account exists for that email, a password reset link has been sent."
ROLE_LABEL = {"doctor": "Doctor", "patient": "Patient", "admin": "Admin"}


def set_session_cookie(response: Response, token: str, max_age: int | None) -> None:
    response.set_cookie(
        key=settings.COOKIE_NAME,
        value=token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite="lax",
        max_age=max_age,
        path="/",
    )


async def issue_session(db: AsyncSession, user: User, response: Response, remember_me: bool) -> datetime:
    """Create a JWT for `user` and set it as the httpOnly cookie. Admins use their configured timeout."""
    lifetime = None
    if user.role == UserRole.admin:
        prefs = await db.get(UserSettings, user.id)
        lifetime = prefs.session_timeout_minutes if prefs else 60
    token, expires_at, max_age = create_access_token(str(user.id), user.role.value, remember_me, lifetime)
    set_session_cookie(response, token, max_age)
    return expires_at


@router.post("/register", response_model=RegisterResponse, status_code=status.HTTP_201_CREATED)
async def register(body: RegisterRequest, request: Request, db: AsyncSession = Depends(get_db)):
    existing = await db.scalar(select(User.id).where(User.email == body.email))
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")

    role = UserRole(body.role)  # RegisterRequest only accepts doctor | patient
    user = User(
        id=uuid.uuid4(),
        full_name=body.full_name,
        email=body.email,
        phone=body.phone,
        password_hash=hash_password(body.password),
        role=role,
        # Doctors must be verified by an admin before they can sign in.
        is_active=role == UserRole.patient,
        verification_status=(VerificationStatus.pending if role == UserRole.doctor else VerificationStatus.not_required).value,
    )
    db.add(user)
    record_audit(db, action="user.registered", actor=None, target=user, details={"role": role.value, "self_registered": True}, request=request)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists")
    await db.refresh(user)

    requires_approval = role == UserRole.doctor
    message = (
        "Registration received. Your doctor account is pending approval before you can sign in."
        if requires_approval
        else "Account created successfully. You can now sign in."
    )
    return RegisterResponse(user=UserOut.model_validate(user), message=message, requires_approval=requires_approval)


@router.post("/login", response_model=LoginResponse)
async def login(body: LoginRequest, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    client_ip = request.client.host if request.client else "unknown"
    limiter_key = f"{body.email}|{client_ip}"
    if login_failures.is_limited(limiter_key):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many failed attempts. Please wait 15 minutes and try again.",
        )

    user = await db.scalar(select(User).where(User.email == body.email))
    # Always run bcrypt so response time does not reveal whether the email exists.
    password_ok = verify_password(body.password, user.password_hash if user else DUMMY_HASH)
    if user is None or not password_ok:
        login_failures.hit(limiter_key)
        record_audit(db, action="auth.login_failed", actor=None, target=user, target_email=body.email, details={"reason": "invalid_credentials"}, request=request)
        await db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=INVALID_CREDENTIALS)

    login_failures.reset(limiter_key)

    if user.role.value != body.role:
        if user.role == UserRole.admin:
            msg = "Admin accounts sign in from the admin sign-in page."
        elif body.role == "admin":
            msg = "This account does not have admin access."
        else:
            label = ROLE_LABEL[user.role.value]
            msg = f"This account is registered as a {label}. Select '{label}' to sign in."
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail={"code": "role_mismatch", "message": msg})
    if not user.is_active:
        if user.role == UserRole.doctor and user.verification_status == VerificationStatus.pending.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "doctor_pending_approval", "message": "Your doctor account is pending approval. You'll be able to sign in once it has been verified."},
            )
        if user.role == UserRole.doctor and user.verification_status == VerificationStatus.rejected.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": "doctor_rejected", "message": "Your doctor verification was not approved. Please contact QHS support."},
            )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "account_inactive", "message": "This account has been deactivated."},
        )

    expires_at = await issue_session(db, user, response, body.remember_me)
    user.last_login_at = datetime.now(timezone.utc)
    record_audit(db, action="auth.login", actor=user, target=user, details={"remember_me": body.remember_me}, request=request)
    await db.commit()
    await db.refresh(user)
    return LoginResponse(user=UserOut.model_validate(user), expires_at=expires_at)


@router.post("/logout", response_model=MessageResponse)
async def logout(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    token = request.cookies.get(settings.COOKIE_NAME)
    if token:
        try:
            payload = decode_access_token(token)
            if not await db.get(RevokedToken, payload["jti"]):
                db.add(RevokedToken(jti=payload["jti"], expires_at=datetime.fromtimestamp(payload["exp"], tz=timezone.utc)))
                user = await db.get(User, uuid.UUID(payload["sub"]))
                if user:
                    record_audit(db, action="auth.logout", actor=user, target=user, request=request)
            await cleanup_revoked_tokens(db)
            await db.commit()
        except (jwt.PyJWTError, ValueError):
            pass  # already invalid; just clear the cookie
    response.delete_cookie(settings.COOKIE_NAME, path="/", secure=settings.COOKIE_SECURE, httponly=True, samesite="lax")
    return MessageResponse(message="Signed out successfully")


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user)):
    return UserOut.model_validate(user)


@router.post("/forgot-password", response_model=MessageResponse)
async def forgot_password(body: ForgotPasswordRequest, request: Request, background: BackgroundTasks, db: AsyncSession = Depends(get_db)):
    # Response is identical whether or not the account exists (no user enumeration),
    # and the reset token is NEVER included in the response.
    if forgot_password_requests.is_limited(body.email):
        return MessageResponse(message=FORGOT_MESSAGE)
    forgot_password_requests.hit(body.email)

    user = await db.scalar(select(User).where(User.email == body.email))
    if user is None or not user.is_active:
        return MessageResponse(message=FORGOT_MESSAGE)

    url = await issue_password_link(db, user, settings.PASSWORD_RESET_EXPIRE_MINUTES)
    record_audit(db, action="auth.password_reset_requested", actor=None, target=user, request=request)
    await db.commit()
    background.add_task(deliver_password_email, user.email, user.full_name, url, settings.PASSWORD_RESET_EXPIRE_MINUTES)
    return MessageResponse(message=FORGOT_MESSAGE)


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password(body: ResetPasswordRequest, request: Request, db: AsyncSession = Depends(get_db)):
    record = await db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == hash_reset_token(body.token)))
    now = datetime.now(timezone.utc)
    if record is None or record.used_at is not None or record.expires_at < now:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This reset link is invalid or has expired. Please request a new one.")
    user = await db.get(User, record.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This reset link is invalid or has expired.")

    user.password_hash = hash_password(body.password)
    user.tokens_valid_after = now  # sign out every existing session
    record.used_at = now
    record_audit(db, action="auth.password_reset", actor=user, target=user, request=request)
    await db.commit()
    return MessageResponse(message="Your password has been reset. You can now sign in.")
