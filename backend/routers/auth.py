"""Authentication endpoints: register, login, refresh, logout, me, forgot/reset password."""
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from core.config import settings
from core.database import get_db
from core.rate_limit import forgot_password_requests, login_failures, registrations
from core.security import DUMMY_HASH, hash_password, hash_token, verify_password
from deps import get_current_user
from models import AccountStatus, Doctor, PasswordResetToken, Patient, User, UserRole, VerificationStatus
from schemas.auth import (
    AuthResponse,
    DoctorRegisterRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    MessageResponse,
    PatientRegisterRequest,
    RegisterResponse,
    ResetPasswordRequest,
    UserOut,
)
from services.audit_service import client_ip, record_audit
from services.auth_service import (
    check_csrf,
    clear_cookies,
    family_for_refresh,
    issue_reset_link,
    revoke_all_sessions,
    revoke_family,
    rotate_session,
    start_session,
)
from services.email_service import send_password_reset
from services.health_id_service import next_health_id

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["auth"])

INVALID_CREDENTIALS = "Invalid email or password"
DUPLICATE = "An account with this email already exists"


async def load_user(db: AsyncSession, user: User) -> UserOut:
    # Use a fresh SELECT with explicit eager loading.
    # db.refresh() after a commit still causes MissingGreenlet on server-computed columns
    # (updated_at has onupdate=func.now() which SQLAlchemy expires at flush time, not commit
    # time, so expire_on_commit=False does not help).  A new query avoids that entirely.
    fresh = await db.scalar(
        select(User).where(User.id == user.id).options(
            selectinload(User.doctor), selectinload(User.patient)
        )
    )
    if fresh is None:
        raise HTTPException(status_code=500, detail="Session error")
    return UserOut.model_validate(fresh)


def _throttle_registration(request: Request) -> None:
    key = client_ip(request) or "unknown"
    if registrations.is_limited(key):
        raise HTTPException(status_code=429, detail="Too many registrations from this network. Please try again later.")
    registrations.hit(key)


async def _create_user(db: AsyncSession, body, role: UserRole) -> User:
    if await db.scalar(select(User.id).where(User.email == body.email)):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DUPLICATE)
    user = User(full_name=body.full_name, email=body.email, phone_number=body.phone_number,
                password_hash=hash_password(body.password), role=role, account_status=AccountStatus.active)
    db.add(user)
    await db.flush()
    return user


async def _commit_registration(db: AsyncSession) -> None:
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=DUPLICATE)


@router.post("/register/patient", response_model=RegisterResponse, status_code=201)
async def register_patient(body: PatientRegisterRequest, request: Request, db: AsyncSession = Depends(get_db)):
    _throttle_registration(request)
    user = await _create_user(db, body, UserRole.patient)  # user + profile in one transaction
    db.add(Patient(user_id=user.id, health_id=await next_health_id(db), date_of_birth=body.date_of_birth,
                   gender=body.gender, blood_group=body.blood_group, emergency_contact=body.emergency_contact,
                   city=body.city, state=body.state))
    record_audit(db, event_type="user.registered", description="Patient self-registered", actor=None, target=user, request=request)
    await _commit_registration(db)
    return RegisterResponse(user=await load_user(db, user), message="Account created successfully. You can now sign in.",
                            requires_verification=False)


@router.post("/register/doctor", response_model=RegisterResponse, status_code=201)
async def register_doctor(body: DoctorRegisterRequest, request: Request, db: AsyncSession = Depends(get_db)):
    _throttle_registration(request)
    user = await _create_user(db, body, UserRole.doctor)
    db.add(Doctor(user_id=user.id, medical_registration_number=body.medical_registration_number,
                  medical_council=body.medical_council, qualification=body.qualification,
                  specialization=body.specialization, hospital_name=body.hospital_name,
                  years_of_experience=body.years_of_experience, city=body.city, state=body.state,
                  verification_status=VerificationStatus.pending))
    record_audit(db, event_type="user.registered", description="Doctor self-registered (pending verification)",
                 actor=None, target=user, new_status="pending", request=request)
    await _commit_registration(db)
    return RegisterResponse(
        user=await load_user(db, user),
        message="Registration received. You can sign in now, but clinical features stay locked until a QHS administrator verifies your account.",
        requires_verification=True,
    )


@router.post("/login", response_model=AuthResponse)
async def login(body: LoginRequest, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    key = f"{body.email}|{client_ip(request)}"
    if login_failures.is_limited(key):
        raise HTTPException(status_code=429, detail="Too many failed attempts. Please wait 15 minutes and try again.")

    user = await db.scalar(select(User).where(User.email == body.email))
    password_ok = verify_password(body.password, user.password_hash if user else DUMMY_HASH)
    # Admin accounts never sign in here; respond exactly like a wrong password.
    if user is None or not password_ok or user.role == UserRole.admin:
        login_failures.hit(key)
        record_audit(db, event_type="auth.login_failed", description="Invalid credentials", actor=None,
                     target_email=body.email, request=request)
        await db.commit()
        raise HTTPException(status_code=401, detail=INVALID_CREDENTIALS)
    login_failures.reset(key)

    if user.role.value != body.role:
        label = user.role.value.capitalize()
        raise HTTPException(status_code=403, detail={"code": "role_mismatch",
                            "message": f"This account is registered as a {label}. Select '{label}' to sign in."})
    if user.account_status != AccountStatus.active:
        raise HTTPException(status_code=403, detail={"code": "account_suspended",
                            "message": "This account is suspended. Please contact QHS support."})

    token, ttl = await start_session(db, user, response, body.remember_me)
    user.last_login = datetime.now(timezone.utc)
    record_audit(db, event_type="auth.login", description=f"Signed in (remember me: {'yes' if body.remember_me else 'no'})",
                 actor=user, target=user, request=request)
    await db.commit()
    return AuthResponse(access_token=token, expires_in=ttl, user=await load_user(db, user))


@router.post("/refresh", response_model=AuthResponse)
async def refresh(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    raw = request.cookies.get(settings.REFRESH_COOKIE)
    if not raw:
        raise HTTPException(status_code=401, detail="No active session")
    check_csrf(request)
    user, token, ttl = await rotate_session(db, raw, response)
    await db.commit()
    return AuthResponse(access_token=token, expires_in=ttl, user=await load_user(db, user))


@router.post("/logout", response_model=MessageResponse)
async def logout(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    raw = request.cookies.get(settings.REFRESH_COOKIE)
    if raw:
        check_csrf(request)
        row = await family_for_refresh(db, raw)
        if row:
            await revoke_family(db, row.family_id)
            user = await db.get(User, row.user_id)
            record_audit(db, event_type="auth.logout", description="Signed out", actor=user, target=user, request=request)
            await db.commit()
    clear_cookies(response)
    return MessageResponse(message="Signed out successfully")


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user)):
    return UserOut.model_validate(user)


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
async def forgot_password(body: ForgotPasswordRequest, request: Request, background: BackgroundTasks, db: AsyncSession = Depends(get_db)):
    configured = settings.smtp_configured
    msg = ("If an account exists for that email, a password reset link has been sent." if configured else
           "Password recovery email is not available yet: this server has no email (SMTP) configuration. Please contact QHS support.")
    result = ForgotPasswordResponse(message=msg, email_delivery_configured=configured)
    if not configured or forgot_password_requests.is_limited(body.email):
        return result
    forgot_password_requests.hit(body.email)
    user = await db.scalar(select(User).where(User.email == body.email))
    if user is None or user.account_status != AccountStatus.active:
        return result
    url = await issue_reset_link(db, user, settings.PASSWORD_RESET_EXPIRE_MINUTES)
    record_audit(db, event_type="auth.password_reset_requested", description="Password reset link requested",
                 actor=None, target=user, request=request)
    await db.commit()
    background.add_task(send_password_reset, user.email, user.full_name, url, settings.PASSWORD_RESET_EXPIRE_MINUTES)
    return result


@router.post("/reset-password", response_model=MessageResponse)
async def reset_password(body: ResetPasswordRequest, request: Request, db: AsyncSession = Depends(get_db)):
    now = datetime.now(timezone.utc)
    record = await db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == hash_token(body.token)).with_for_update())
    if record is None or record.used_at is not None or record.expires_at < now:
        raise HTTPException(status_code=400, detail="This reset link is invalid or has expired. Please request a new one.")
    user = await db.get(User, record.user_id)
    if user is None or user.account_status != AccountStatus.active:
        raise HTTPException(status_code=400, detail="This reset link is invalid or has expired.")
    user.password_hash = hash_password(body.password)
    record.used_at = now
    await revoke_all_sessions(db, user)
    record_audit(db, event_type="auth.password_reset", description="Password reset completed; all sessions revoked",
                 actor=user, target=user, request=request)
    await db.commit()
    return MessageResponse(message="Your password has been reset. You can now sign in.")
