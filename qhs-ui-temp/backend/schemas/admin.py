"""Admin panel schemas. Mirrored by hand in frontend/src/lib/types.ts. No password fields, ever."""
import re
import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from schemas.auth import NAME_RE, PHONE_RE, validate_password_strength

ManagedRole = Literal["doctor", "patient"]  # admins cannot grant the admin role from the panel
VerificationLiteral = Literal["not_required", "pending", "approved", "rejected"]


def _clean_name(v: str) -> str:
    v = " ".join(v.split())
    if len(v) < 2 or len(v) > 100 or not NAME_RE.match(v):
        raise ValueError("Full name may contain only letters, spaces, apostrophes, dots and hyphens")
    return v


def _clean_phone(v: str) -> str:
    v = v.strip()
    digits = re.sub(r"\D", "", v)
    if not PHONE_RE.match(v) or not 7 <= len(digits) <= 15:
        raise ValueError("Enter a valid phone number (7-15 digits, optional leading +)")
    return v


class AdminUserOut(BaseModel):
    """Account fields only — no clinical data, no password hash."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str
    phone: str
    role: Literal["doctor", "patient", "admin"]
    is_active: bool
    verification_status: VerificationLiteral
    verification_note: str | None
    verified_at: datetime | None
    last_login_at: datetime | None
    created_at: datetime
    updated_at: datetime


class UserListResponse(BaseModel):
    items: list[AdminUserOut]
    total: int
    page: int
    page_size: int


class AdminCreateUser(BaseModel):
    full_name: str
    email: EmailStr
    phone: str
    role: ManagedRole

    @field_validator("full_name")
    @classmethod
    def _n(cls, v: str) -> str:
        return _clean_name(v)

    @field_validator("phone")
    @classmethod
    def _p(cls, v: str) -> str:
        return _clean_phone(v)

    @field_validator("email")
    @classmethod
    def _e(cls, v: str) -> str:
        return v.strip().lower()


class AdminUpdateUser(BaseModel):
    full_name: str | None = None
    email: EmailStr | None = None
    phone: str | None = None
    role: ManagedRole | None = None

    @field_validator("full_name")
    @classmethod
    def _n(cls, v: str | None) -> str | None:
        return None if v is None else _clean_name(v)

    @field_validator("phone")
    @classmethod
    def _p(cls, v: str | None) -> str | None:
        return None if v is None else _clean_phone(v)

    @field_validator("email")
    @classmethod
    def _e(cls, v: str | None) -> str | None:
        return None if v is None else v.strip().lower()


class CreateUserResponse(BaseModel):
    user: AdminUserOut
    message: str


class VerificationDecision(BaseModel):
    note: str | None = Field(default=None, max_length=500)


class RejectDecision(BaseModel):
    reason: str = Field(min_length=5, max_length=500)


class CountByRole(BaseModel):
    doctors: int
    patients: int
    admins: int


class TrendPoint(BaseModel):
    period: str  # YYYY-MM-DD or YYYY-MM
    doctors: int
    patients: int


class ActivityCount(BaseModel):
    category: str
    count: int


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    created_at: datetime
    actor_id: uuid.UUID | None
    actor_email: str | None
    actor_role: str | None
    action: str
    target_user_id: uuid.UUID | None
    target_email: str | None
    details: dict
    ip_address: str | None


class AdminStats(BaseModel):
    totals: CountByRole
    active_accounts: int
    inactive_accounts: int
    pending_verifications: int
    rejected_verifications: int
    registrations_30d: list[TrendPoint]
    activity_7d: list[ActivityCount]
    recent_admin_activity: list[AuditLogOut]


class AuditLogPage(BaseModel):
    items: list[AuditLogOut]
    total: int
    page: int
    page_size: int
    available_actions: list[str]


class StatusSplit(BaseModel):
    role: str
    active: int
    inactive: int


class DailyActivity(BaseModel):
    date: str
    logins: int
    account_changes: int
    verifications: int


class ReportsResponse(BaseModel):
    months: int
    monthly_registrations: list[TrendPoint]
    status_by_role: list[StatusSplit]
    activity_trend: list[DailyActivity]
    totals: CountByRole


class AdminPreferences(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    notify_new_doctor: bool
    notify_security: bool
    notify_weekly_digest: bool
    session_timeout_minutes: int = Field(ge=15, le=480)


class AdminSettingsResponse(BaseModel):
    profile: AdminUserOut
    preferences: AdminPreferences


class AdminProfileUpdate(BaseModel):
    full_name: str
    phone: str

    @field_validator("full_name")
    @classmethod
    def _n(cls, v: str) -> str:
        return _clean_name(v)

    @field_validator("phone")
    @classmethod
    def _p(cls, v: str) -> str:
        return _clean_phone(v)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str
    confirm_password: str

    @field_validator("new_password")
    @classmethod
    def _pw(cls, v: str) -> str:
        return validate_password_strength(v)

    @model_validator(mode="after")
    def _match(self) -> "ChangePasswordRequest":
        if self.new_password != self.confirm_password:
            raise ValueError("Passwords do not match")
        if self.new_password == self.current_password:
            raise ValueError("New password must be different from the current password")
        return self
