"""Admin panel API. Every route depends on require_admin (role re-read from PostgreSQL per request).

Admins manage ACCOUNTS only: they cannot read or modify clinical data (genetic results, prescriptions,
doses), cannot grant the admin role, and cannot modify other admin accounts from the API.
"""
import secrets
import uuid
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import Date, String, and_, cast, func, or_, select, true
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from core.security import hash_password, verify_password
from deps import require_admin
from models.user import AuditLog, User, UserRole, UserSettings, VerificationStatus
from routers.auth import issue_session
from schemas.admin import (
    ActivityCount,
    AdminCreateUser,
    AdminPreferences,
    AdminProfileUpdate,
    AdminSettingsResponse,
    AdminStats,
    AdminUpdateUser,
    AdminUserOut,
    AuditLogOut,
    AuditLogPage,
    ChangePasswordRequest,
    CountByRole,
    CreateUserResponse,
    DailyActivity,
    RejectDecision,
    ReportsResponse,
    StatusSplit,
    TrendPoint,
    UserListResponse,
    VerificationDecision,
)
from schemas.auth import MessageResponse
from services.accounts import deliver_password_email, issue_password_link, record_audit, revoke_password_links

router = APIRouter(prefix="/admin", tags=["admin"])

INVITE_MINUTES = 24 * 60
AUDIT_ACTIONS = [
    "auth.login", "auth.login_failed", "auth.logout", "auth.password_reset_requested", "auth.password_reset",
    "user.registered", "user.created", "user.updated", "user.role_changed", "user.activated", "user.deactivated",
    "user.password_link_sent", "doctor.approved", "doctor.rejected",
    "admin.profile_updated", "admin.password_changed", "admin.preferences_updated", "admin.sessions_revoked",
]


def _utc_day(col):
    return cast(func.timezone("UTC", col), Date)


async def _get_managed_user(db: AsyncSession, user_id: uuid.UUID, admin: User) -> User:
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == admin.id:
        raise HTTPException(status_code=403, detail="Manage your own account from System Settings")
    if user.role == UserRole.admin:
        raise HTTPException(status_code=403, detail="Admin accounts can only be managed from the server")
    return user


async def _role_counts(db: AsyncSession) -> CountByRole:
    rows = (await db.execute(select(User.role, func.count()).group_by(User.role))).all()
    m = {r.value: c for r, c in rows}
    return CountByRole(doctors=m.get("doctor", 0), patients=m.get("patient", 0), admins=m.get("admin", 0))


# ---------------------------------------------------------------- dashboard
@router.get("/stats", response_model=AdminStats)
async def stats(admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    totals = await _role_counts(db)
    active = await db.scalar(select(func.count()).where(User.is_active.is_(True))) or 0
    inactive = await db.scalar(select(func.count()).where(User.is_active.is_(False))) or 0
    pending = await db.scalar(select(func.count()).where(User.role == UserRole.doctor, User.verification_status == "pending")) or 0
    rejected = await db.scalar(select(func.count()).where(User.role == UserRole.doctor, User.verification_status == "rejected")) or 0

    today = datetime.now(timezone.utc).date()
    start = today - timedelta(days=29)
    day = _utc_day(User.created_at)
    reg_rows = (await db.execute(
        select(day, User.role, func.count()).where(day >= start, User.role != UserRole.admin).group_by(day, User.role)
    )).all()
    reg = {}
    for d, r, c in reg_rows:
        reg.setdefault(d, {})[r.value] = c
    registrations = [
        TrendPoint(period=(start + timedelta(days=i)).isoformat(),
                   doctors=reg.get(start + timedelta(days=i), {}).get("doctor", 0),
                   patients=reg.get(start + timedelta(days=i), {}).get("patient", 0))
        for i in range(30)
    ]

    since = datetime.now(timezone.utc) - timedelta(days=7)
    category = func.split_part(AuditLog.action, ".", 1)
    act_rows = (await db.execute(select(category, func.count()).where(AuditLog.created_at >= since).group_by(category))).all()
    labels = {"auth": "Sign-in activity", "user": "Account changes", "doctor": "Doctor verifications", "admin": "Admin settings"}
    activity = [ActivityCount(category=labels.get(k, k), count=c) for k, c in sorted(act_rows, key=lambda x: -x[1])]

    recent = (await db.scalars(
        select(AuditLog).where(AuditLog.actor_role == "admin", AuditLog.action.notin_(["auth.login", "auth.logout"]))
        .order_by(AuditLog.created_at.desc()).limit(8)
    )).all()
    return AdminStats(
        totals=totals, active_accounts=active, inactive_accounts=inactive, pending_verifications=pending,
        rejected_verifications=rejected, registrations_30d=registrations, activity_7d=activity,
        recent_admin_activity=[AuditLogOut.model_validate(a) for a in recent],
    )


# ---------------------------------------------------------------- user management
@router.get("/users", response_model=UserListResponse)
async def list_users(
    role: Literal["doctor", "patient"] = Query(...),
    status_filter: Literal["all", "active", "inactive"] = Query("all", alias="status"),
    verification: Literal["all", "pending", "approved", "rejected", "not_required"] = Query("all"),
    q: str = Query("", max_length=100),
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    conds = [User.role == UserRole(role)]
    if status_filter != "all":
        conds.append(User.is_active.is_(status_filter == "active"))
    if verification != "all":
        conds.append(User.verification_status == verification)
    if q.strip():
        like = f"%{q.strip().lower()}%"
        conds.append(or_(func.lower(User.full_name).like(like), User.email.like(like), User.phone.like(like), cast(User.id, String).like(like)))
    where = and_(*conds)
    total = await db.scalar(select(func.count()).select_from(User).where(where)) or 0
    rows = (await db.scalars(select(User).where(where).order_by(User.created_at.desc()).offset((page - 1) * page_size).limit(page_size))).all()
    return UserListResponse(items=[AdminUserOut.model_validate(u) for u in rows], total=total, page=page, page_size=page_size)


@router.get("/users/{user_id}", response_model=AdminUserOut)
async def get_user(user_id: uuid.UUID, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="User not found")
    return AdminUserOut.model_validate(user)


@router.post("/users", response_model=CreateUserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(body: AdminCreateUser, request: Request, background: BackgroundTasks,
                      admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    if await db.scalar(select(User.id).where(User.email == body.email)):
        raise HTTPException(status_code=409, detail="An account with this email already exists")
    role = UserRole(body.role)
    now = datetime.now(timezone.utc)
    user = User(
        id=uuid.uuid4(), full_name=body.full_name, email=body.email, phone=body.phone,
        # Unusable random password: the user sets their own via the emailed link.
        password_hash=hash_password(secrets.token_urlsafe(32)), role=role, is_active=True,
        verification_status=(VerificationStatus.approved if role == UserRole.doctor else VerificationStatus.not_required).value,
        verified_at=now if role == UserRole.doctor else None,
        verified_by=admin.id if role == UserRole.doctor else None,
    )
    db.add(user)
    await db.flush()
    url = await issue_password_link(db, user, INVITE_MINUTES)
    record_audit(db, action="user.created", actor=admin, target=user, details={"role": role.value}, request=request)
    await db.commit()
    await db.refresh(user)
    background.add_task(deliver_password_email, user.email, user.full_name, url, INVITE_MINUTES)
    return CreateUserResponse(user=AdminUserOut.model_validate(user), message=f"Account created. A set-password link was emailed to {user.email}.")


@router.patch("/users/{user_id}", response_model=AdminUserOut)
async def update_user(user_id: uuid.UUID, body: AdminUpdateUser, request: Request,
                      admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    user = await _get_managed_user(db, user_id, admin)
    changes: dict[str, dict[str, str]] = {}
    if body.email and body.email != user.email:
        if await db.scalar(select(User.id).where(User.email == body.email, User.id != user.id)):
            raise HTTPException(status_code=409, detail="An account with this email already exists")
        changes["email"] = {"from": user.email, "to": body.email}
        user.email = body.email
        await revoke_password_links(db, user.id)  # links sent to the old address must stop working
    for field in ("full_name", "phone"):
        val = getattr(body, field)
        if val is not None and val != getattr(user, field):
            changes[field] = {"from": getattr(user, field), "to": val}
            setattr(user, field, val)
    if changes:
        record_audit(db, action="user.updated", actor=admin, target=user, details={"changes": changes}, request=request)
    if body.role and body.role != user.role.value:
        old = user.role.value
        user.role = UserRole(body.role)
        # Becoming a doctor via admin = admin vouches; becoming a patient clears verification.
        if user.role == UserRole.doctor:
            user.verification_status, user.verified_at, user.verified_by = "approved", datetime.now(timezone.utc), admin.id
        else:
            user.verification_status, user.verified_at, user.verified_by = "not_required", None, None
        user.tokens_valid_after = datetime.now(timezone.utc)  # old-role sessions end now
        record_audit(db, action="user.role_changed", actor=admin, target=user, details={"from": old, "to": body.role}, request=request)
    await db.commit()
    await db.refresh(user)
    return AdminUserOut.model_validate(user)


@router.post("/users/{user_id}/activate", response_model=AdminUserOut)
async def activate_user(user_id: uuid.UUID, request: Request, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    user = await _get_managed_user(db, user_id, admin)
    if user.role == UserRole.doctor and user.verification_status != "approved":
        raise HTTPException(status_code=409, detail="Doctor accounts must be approved in Doctor Verification first")
    if not user.is_active:
        user.is_active = True
        record_audit(db, action="user.activated", actor=admin, target=user, request=request)
        await db.commit()
        await db.refresh(user)
    return AdminUserOut.model_validate(user)


@router.post("/users/{user_id}/deactivate", response_model=AdminUserOut)
async def deactivate_user(user_id: uuid.UUID, request: Request, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    user = await _get_managed_user(db, user_id, admin)
    if user.is_active:
        user.is_active = False
        user.tokens_valid_after = datetime.now(timezone.utc)
        await revoke_password_links(db, user.id)
        record_audit(db, action="user.deactivated", actor=admin, target=user, request=request)
        await db.commit()
        await db.refresh(user)
    return AdminUserOut.model_validate(user)


@router.post("/users/{user_id}/send-password-link", response_model=MessageResponse)
async def send_password_link(user_id: uuid.UUID, request: Request, background: BackgroundTasks,
                             admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    user = await _get_managed_user(db, user_id, admin)
    if not user.is_active:
        raise HTTPException(status_code=409, detail="Activate the account before sending a password link")
    url = await issue_password_link(db, user, INVITE_MINUTES)
    record_audit(db, action="user.password_link_sent", actor=admin, target=user, request=request)
    await db.commit()
    background.add_task(deliver_password_email, user.email, user.full_name, url, INVITE_MINUTES)
    return MessageResponse(message=f"A set-password link was emailed to {user.email}.")


# ---------------------------------------------------------------- doctor verification
@router.get("/verifications", response_model=UserListResponse)
async def list_verifications(
    status_filter: Literal["pending", "approved", "rejected"] = Query("pending", alias="status"),
    admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db),
):
    where = and_(User.role == UserRole.doctor, User.verification_status == status_filter)
    rows = (await db.scalars(select(User).where(where).order_by(User.created_at.desc()).limit(200))).all()
    return UserListResponse(items=[AdminUserOut.model_validate(u) for u in rows], total=len(rows), page=1, page_size=200)


async def _get_doctor(db: AsyncSession, user_id: uuid.UUID) -> User:
    user = await db.get(User, user_id)
    if user is None or user.role != UserRole.doctor:
        raise HTTPException(status_code=404, detail="Doctor request not found")
    return user


@router.post("/verifications/{user_id}/approve", response_model=AdminUserOut)
async def approve_doctor(user_id: uuid.UUID, body: VerificationDecision, request: Request,
                         admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    user = await _get_doctor(db, user_id)
    if user.verification_status == "approved":
        raise HTTPException(status_code=409, detail="This doctor is already approved")
    previous = user.verification_status
    now = datetime.now(timezone.utc)
    user.verification_status, user.verified_at, user.verified_by = "approved", now, admin.id
    user.verification_note = body.note
    user.is_active = True
    record_audit(db, action="doctor.approved", actor=admin, target=user, details={"previous_status": previous, "note": body.note or ""}, request=request)
    await db.commit()
    await db.refresh(user)
    return AdminUserOut.model_validate(user)


@router.post("/verifications/{user_id}/reject", response_model=AdminUserOut)
async def reject_doctor(user_id: uuid.UUID, body: RejectDecision, request: Request,
                        admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    user = await _get_doctor(db, user_id)
    if user.verification_status == "rejected":
        raise HTTPException(status_code=409, detail="This request is already rejected")
    previous = user.verification_status
    now = datetime.now(timezone.utc)
    user.verification_status, user.verified_at, user.verified_by = "rejected", now, admin.id
    user.verification_note = body.reason
    user.is_active = False
    user.tokens_valid_after = now
    await revoke_password_links(db, user.id)
    record_audit(db, action="doctor.rejected", actor=admin, target=user, details={"previous_status": previous, "reason": body.reason}, request=request)
    await db.commit()
    await db.refresh(user)
    return AdminUserOut.model_validate(user)


# ---------------------------------------------------------------- audit logs (read-only)
@router.get("/audit-logs", response_model=AuditLogPage)
async def audit_logs(
    user: str = Query("", max_length=255, description="Matches actor or target email"),
    action: str = Query("", max_length=50),
    date_from: date | None = Query(None),
    date_to: date | None = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    admin: User = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    conds = []
    if user.strip():
        like = f"%{user.strip().lower()}%"
        conds.append(or_(func.lower(AuditLog.actor_email).like(like), func.lower(AuditLog.target_email).like(like)))
    if action:
        if action not in AUDIT_ACTIONS:
            raise HTTPException(status_code=422, detail="Unknown action filter")
        conds.append(AuditLog.action == action)
    if date_from:
        conds.append(AuditLog.created_at >= datetime.combine(date_from, time.min, tzinfo=timezone.utc))
    if date_to:
        conds.append(AuditLog.created_at < datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=timezone.utc))
    if date_from and date_to and date_from > date_to:
        raise HTTPException(status_code=422, detail="date_from must be on or before date_to")
    where = and_(*conds) if conds else true()
    total = await db.scalar(select(func.count()).select_from(AuditLog).where(where)) or 0
    rows = (await db.scalars(select(AuditLog).where(where).order_by(AuditLog.created_at.desc()).offset((page - 1) * page_size).limit(page_size))).all()
    return AuditLogPage(items=[AuditLogOut.model_validate(a) for a in rows], total=total, page=page, page_size=page_size, available_actions=AUDIT_ACTIONS)


# ---------------------------------------------------------------- reports
@router.get("/reports", response_model=ReportsResponse)
async def reports(months: int = Query(6), admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    if months not in (3, 6, 12):
        raise HTTPException(status_code=422, detail="months must be 3, 6 or 12")
    today = datetime.now(timezone.utc).date()
    first = date(today.year, today.month, 1)
    periods = []
    y, m = first.year, first.month
    for _ in range(months):
        periods.append(f"{y:04d}-{m:02d}")
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    periods.reverse()
    month = func.to_char(func.timezone("UTC", User.created_at), "YYYY-MM")
    rows = (await db.execute(select(month, User.role, func.count()).where(month >= periods[0], User.role != UserRole.admin).group_by(month, User.role))).all()
    agg: dict[str, dict[str, int]] = {}
    for p, r, c in rows:
        agg.setdefault(p, {})[r.value] = c
    monthly = [TrendPoint(period=p, doctors=agg.get(p, {}).get("doctor", 0), patients=agg.get(p, {}).get("patient", 0)) for p in periods]

    split_rows = (await db.execute(select(User.role, User.is_active, func.count()).group_by(User.role, User.is_active))).all()
    split: dict[str, dict[bool, int]] = {}
    for r, a, c in split_rows:
        split.setdefault(r.value, {})[a] = c
    status_by_role = [StatusSplit(role=r, active=split.get(r, {}).get(True, 0), inactive=split.get(r, {}).get(False, 0)) for r in ("doctor", "patient", "admin")]

    start = today - timedelta(days=29)
    day = _utc_day(AuditLog.created_at)
    cat = func.split_part(AuditLog.action, ".", 1)
    act_rows = (await db.execute(select(day, cat, func.count()).where(day >= start).group_by(day, cat))).all()
    acts: dict[date, dict[str, int]] = {}
    for d, k, c in act_rows:
        acts.setdefault(d, {})[k] = c
    trend = []
    for i in range(30):
        d = start + timedelta(days=i)
        a = acts.get(d, {})
        trend.append(DailyActivity(date=d.isoformat(), logins=a.get("auth", 0), account_changes=a.get("user", 0) + a.get("admin", 0), verifications=a.get("doctor", 0)))
    return ReportsResponse(months=months, monthly_registrations=monthly, status_by_role=status_by_role, activity_trend=trend, totals=await _role_counts(db))


# ---------------------------------------------------------------- admin settings (self only)
async def _prefs(db: AsyncSession, admin: User) -> UserSettings:
    prefs = await db.get(UserSettings, admin.id)
    if prefs is None:
        prefs = UserSettings(user_id=admin.id, notify_new_doctor=True, notify_security=True, notify_weekly_digest=False, session_timeout_minutes=60)
        db.add(prefs)
        await db.flush()
    return prefs


@router.get("/settings", response_model=AdminSettingsResponse)
async def get_settings(admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    prefs = await _prefs(db, admin)
    await db.commit()
    return AdminSettingsResponse(profile=AdminUserOut.model_validate(admin), preferences=AdminPreferences.model_validate(prefs))


@router.patch("/settings/profile", response_model=AdminUserOut)
async def update_profile(body: AdminProfileUpdate, request: Request, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    changes = {f: {"from": getattr(admin, f), "to": getattr(body, f)} for f in ("full_name", "phone") if getattr(body, f) != getattr(admin, f)}
    if changes:
        admin.full_name, admin.phone = body.full_name, body.phone
        record_audit(db, action="admin.profile_updated", actor=admin, target=admin, details={"changes": changes}, request=request)
        await db.commit()
        await db.refresh(admin)
    return AdminUserOut.model_validate(admin)


@router.put("/settings/preferences", response_model=AdminPreferences)
async def update_preferences(body: AdminPreferences, request: Request, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    prefs = await _prefs(db, admin)
    for f in ("notify_new_doctor", "notify_security", "notify_weekly_digest", "session_timeout_minutes"):
        setattr(prefs, f, getattr(body, f))
    record_audit(db, action="admin.preferences_updated", actor=admin, target=admin, details=body.model_dump(), request=request)
    await db.commit()
    return AdminPreferences.model_validate(prefs)


@router.post("/settings/password", response_model=MessageResponse)
async def change_password(body: ChangePasswordRequest, request: Request, response: Response,
                          admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    if not verify_password(body.current_password, admin.password_hash):
        raise HTTPException(status_code=400, detail="Current password is incorrect")
    admin.password_hash = hash_password(body.new_password)
    admin.tokens_valid_after = datetime.now(timezone.utc)  # end all other sessions
    await revoke_password_links(db, admin.id)  # older reset links must not undo this change
    record_audit(db, action="admin.password_changed", actor=admin, target=admin, request=request)
    await db.commit()
    await issue_session(db, admin, response, remember_me=False)  # keep this browser signed in
    return MessageResponse(message="Password changed. Other sessions were signed out.")


@router.post("/settings/revoke-sessions", response_model=MessageResponse)
async def revoke_sessions(request: Request, response: Response, admin: User = Depends(require_admin), db: AsyncSession = Depends(get_db)):
    admin.tokens_valid_after = datetime.now(timezone.utc)
    record_audit(db, action="admin.sessions_revoked", actor=admin, target=admin, request=request)
    await db.commit()
    await issue_session(db, admin, response, remember_me=False)
    return MessageResponse(message="All other sessions were signed out.")
