"""Administrator API. Every route (except login) depends on require_admin: identity, role, status and session
are re-validated against the database per request. Admins manage accounts and verification only - no clinical data."""
import re
import uuid
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal

import pyotp
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from core.config import settings
from core.database import get_db
from core.rate_limit import admin_login_failures
from core.security import DUMMY_HASH, verify_password
from deps import require_admin
from models import AccountStatus, AuditLog, User, UserRole, VerificationStatus
from routers.auth import load_user
from schemas.admin import (
    AdminDashboard,
    AdminDoctorOut,
    AdminPatientOut,
    AuditLogOut,
    AuditLogPage,
    DoctorPage,
    DoctorStatusUpdate,
    PatientPage,
    PatientStatusUpdate,
    SystemSettings,
    TrendPoint,
)
from schemas.auth import AdminLoginRequest, AuthResponse
from services.audit_service import client_ip, record_audit
from services.auth_service import revoke_all_sessions, start_session

router = APIRouter(prefix="/admin", tags=["admin"])

EVENT_TYPES = [
    "auth.login", "auth.login_failed", "auth.logout", "auth.password_reset_requested", "auth.password_reset",
    "user.registered", "admin.login", "admin.login_failed", "doctor.verified", "doctor.rejected", "doctor.suspended",
    "doctor.reactivated", "patient.suspended", "patient.reactivated", "admin.created", "admin.mfa_enabled",
]
# Allowed doctor transitions: current -> targets
DOCTOR_TRANSITIONS = {
    "pending": {"verified", "rejected", "suspended"},
    "verified": {"suspended", "rejected"},
    "rejected": {"verified", "suspended"},
    "suspended": {"verified"},
}


@router.post("/login", response_model=AuthResponse)
async def admin_login(body: AdminLoginRequest, request: Request, response: Response, db=Depends(get_db)):
    key = f"{body.email}|{client_ip(request)}"
    if admin_login_failures.is_limited(key):
        raise HTTPException(status_code=429, detail="Too many failed attempts. Please wait 15 minutes and try again.")
    user = await User.find_one(db, {"email": body.email})
    ok = verify_password(body.password, user.password_hash if user else DUMMY_HASH)
    if user is None or not ok or user.role != UserRole.admin or user.account_status != AccountStatus.active:
        admin_login_failures.hit(key)
        await record_audit(db, event_type="admin.login_failed", description="Admin sign-in failed", actor=None,
                           target_email=body.email, request=request)
        raise HTTPException(status_code=401, detail="Invalid email or password")

    if user.mfa_enabled and user.mfa_secret:
        if not body.otp_code:
            raise HTTPException(status_code=401, detail={"code": "mfa_required", "message": "Enter the 6-digit code from your authenticator app."})
        if not pyotp.TOTP(user.mfa_secret).verify(body.otp_code, valid_window=1):
            admin_login_failures.hit(key)
            raise HTTPException(status_code=401, detail={"code": "mfa_invalid", "message": "That verification code is not valid."})
    elif settings.admin_mfa_required:
        raise HTTPException(status_code=403, detail={"code": "mfa_setup_required",
                            "message": "MFA is required for administrators. Enable it with: python manage.py enable-admin-mfa <email>"})
    admin_login_failures.reset(key)

    token, ttl = await start_session(db, user, response, remember_me=False)
    await User.col(db).update_one({"_id": user.id}, {"$set": {"last_login": datetime.now(timezone.utc)}})
    await record_audit(db, event_type="admin.login", description="Administrator signed in", actor=user, target=user, request=request)
    return AuthResponse(access_token=token, expires_in=ttl, user=await load_user(db, user))


@router.get("/dashboard", response_model=AdminDashboard)
async def dashboard(admin: User = Depends(require_admin), db=Depends(get_db)):
    start = datetime.now(timezone.utc).date() - timedelta(days=29)
    start_dt = datetime.combine(start, time.min, tzinfo=timezone.utc)
    agg: dict = {}
    async for d in User.col(db).find({"created_at": {"$gte": start_dt}, "role": {"$ne": "admin"}}, {"created_at": 1, "role": 1}):
        day = agg.setdefault(d["created_at"].astimezone(timezone.utc).date(), {})
        day[d["role"]] = day.get(d["role"], 0) + 1
    regs = [TrendPoint(period=(start + timedelta(days=i)).isoformat(),
                       doctors=agg.get(start + timedelta(days=i), {}).get("doctor", 0),
                       patients=agg.get(start + timedelta(days=i), {}).get("patient", 0)) for i in range(30)]
    recent = await AuditLog.find(db, {"actor_role": "admin", "event_type": {"$ne": "admin.login"}},
                                 sort=[("timestamp", -1)], limit=8)
    return AdminDashboard(
        total_doctors=await User.count(db, {"role": "doctor"}),
        total_patients=await User.count(db, {"role": "patient"}),
        pending_doctors=await User.count(db, {"doctor.verification_status": "pending"}),
        verified_doctors=await User.count(db, {"doctor.verification_status": "verified"}),
        rejected_doctors=await User.count(db, {"doctor.verification_status": "rejected"}),
        suspended_accounts=await User.count(db, {"role": {"$ne": "admin"}, "account_status": "suspended"}),
        registrations_30d=regs,
        recent_admin_activity=[AuditLogOut.model_validate(a) for a in recent],
    )


def _search(q: str, *fields: str) -> dict:
    rx = {"$regex": re.escape(q.strip()), "$options": "i"}
    return {"$or": [{f: rx} for f in ("full_name", "email", "phone_number", *fields)]}


def _doctor_out(u: User) -> AdminDoctorOut:
    out = AdminDoctorOut.model_validate(u)
    out.verification_notes = u.doctor.verification_notes
    return out


async def _page(db, query: dict, page: int, page_size: int) -> tuple[list[User], int]:
    total = await User.count(db, query)
    rows = await User.find(db, query, sort=[("created_at", -1)], skip=(page - 1) * page_size, limit=page_size)
    return rows, total


async def _doctor_page(db, conds: list[dict], page: int, page_size: int) -> DoctorPage:
    rows, total = await _page(db, {"$and": [{"role": "doctor", "doctor.id": {"$exists": True}}, *conds]}, page, page_size)
    return DoctorPage(items=[_doctor_out(u) for u in rows], total=total, page=page, page_size=page_size)


@router.get("/doctors", response_model=DoctorPage)
async def list_doctors(
    verification: Literal["all", "pending", "verified", "rejected", "suspended"] = "all",
    q: str = Query("", max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    admin: User = Depends(require_admin),
    db=Depends(get_db),
):
    conds = []
    if verification != "all":
        conds.append({"doctor.verification_status": verification})
    if q.strip():
        conds.append(_search(q, "doctor.medical_registration_number", "doctor.hospital_name"))
    return await _doctor_page(db, conds, page, page_size)


@router.get("/doctors/pending", response_model=DoctorPage)
async def pending_doctors(admin: User = Depends(require_admin), db=Depends(get_db)):
    return await _doctor_page(db, [{"doctor.verification_status": "pending"}], 1, 100)


@router.patch("/doctors/{user_id}/status", response_model=AdminDoctorOut)
async def update_doctor_status(user_id: uuid.UUID, body: DoctorStatusUpdate, request: Request,
                               admin: User = Depends(require_admin), db=Depends(get_db)):
    user = await User.get(db, user_id)
    if user is None or user.role != UserRole.doctor or user.doctor is None:
        raise HTTPException(status_code=404, detail="Doctor not found")
    doc = user.doctor
    prev = doc.verification_status.value
    if body.status not in DOCTOR_TRANSITIONS[prev]:
        raise HTTPException(status_code=409, detail=f"Cannot change a {prev} doctor to {body.status}")

    now = datetime.now(timezone.utc)
    doc.verification_status = VerificationStatus(body.status)
    doc.verification_notes = body.reason
    doc.verified_by, doc.verified_at, doc.updated_at = admin.id, now, now
    if body.status == "suspended":
        user.account_status = AccountStatus.suspended
        await revoke_all_sessions(db, user)
        event = "doctor.suspended"
    elif body.status == "verified":
        user.account_status = AccountStatus.active
        event = "doctor.reactivated" if prev == "suspended" else "doctor.verified"
    else:
        event = "doctor.rejected"
    await user.save(db)
    await record_audit(db, event_type=event, description=f"Doctor verification status {prev} -> {body.status} (admin review, not medical-council verification)",
                       actor=admin, target=user, previous_status=prev, new_status=body.status, reason=body.reason, request=request)
    return _doctor_out(user)


@router.get("/patients", response_model=PatientPage)
async def list_patients(
    status: Literal["all", "active", "suspended"] = "all",
    q: str = Query("", max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    admin: User = Depends(require_admin),
    db=Depends(get_db),
):
    conds: list[dict] = [{"role": "patient", "patient.id": {"$exists": True}}]
    if status != "all":
        conds.append({"account_status": status})
    if q.strip():
        conds.append(_search(q, "patient.health_id"))
    rows, total = await _page(db, {"$and": conds}, page, page_size)
    return PatientPage(items=[AdminPatientOut.model_validate(u) for u in rows], total=total, page=page, page_size=page_size)


@router.patch("/patients/{user_id}/status", response_model=AdminPatientOut)
async def update_patient_status(user_id: uuid.UUID, body: PatientStatusUpdate, request: Request,
                                admin: User = Depends(require_admin), db=Depends(get_db)):
    user = await User.get(db, user_id)
    if user is None or user.role != UserRole.patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    prev = user.account_status.value
    if prev == body.account_status:
        raise HTTPException(status_code=409, detail=f"Account is already {prev}")
    user.account_status = AccountStatus(body.account_status)
    if body.account_status == "suspended":
        await revoke_all_sessions(db, user)
    await user.save(db)
    await record_audit(db, event_type="patient.suspended" if body.account_status == "suspended" else "patient.reactivated",
                       description=f"Patient account status {prev} -> {body.account_status}", actor=admin, target=user,
                       previous_status=prev, new_status=body.account_status, reason=body.reason, request=request)
    return AdminPatientOut.model_validate(user)


@router.get("/audit-logs", response_model=AuditLogPage)
async def audit_logs(
    q: str = Query("", max_length=255, description="Matches actor or target email"),
    event_type: str = Query("", max_length=50),
    date_from: date | None = None,
    date_to: date | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=100),
    admin: User = Depends(require_admin),
    db=Depends(get_db),
):
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=422, detail="date_from must be on or before date_to")
    query: dict = {}
    if q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        query["$or"] = [{"actor_email": rx}, {"target_email": rx}, {"target_user_id": rx}]
    if event_type:
        if event_type not in EVENT_TYPES:
            raise HTTPException(status_code=422, detail="Unknown event type")
        query["event_type"] = event_type
    ts: dict = {}
    if date_from:
        ts["$gte"] = datetime.combine(date_from, time.min, tzinfo=timezone.utc)
    if date_to:
        ts["$lt"] = datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=timezone.utc)
    if ts:
        query["timestamp"] = ts
    total = await AuditLog.count(db, query)
    rows = await AuditLog.find(db, query, sort=[("timestamp", -1)], skip=(page - 1) * page_size, limit=page_size)
    return AuditLogPage(items=[AuditLogOut.model_validate(a) for a in rows], total=total, page=page,
                        page_size=page_size, available_event_types=EVENT_TYPES)


@router.get("/settings", response_model=SystemSettings)
async def system_settings(admin: User = Depends(require_admin)):
    return SystemSettings(
        app_env=settings.APP_ENV, access_token_minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES,
        remember_me_days=min(settings.REFRESH_TOKEN_EXPIRE_DAYS, 7), session_hours=settings.SESSION_REFRESH_HOURS,
        admin_session_hours=settings.ADMIN_SESSION_HOURS, password_reset_minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES,
        smtp_configured=settings.smtp_configured, admin_mfa_required=settings.admin_mfa_required,
        my_mfa_enabled=admin.mfa_enabled,
    )
