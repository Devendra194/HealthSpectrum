"""Admin schemas. Account + professional fields only: no password hashes, no clinical records."""
import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from schemas.doctor import DoctorOut
from schemas.patient import PatientOut


class AdminAccountOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str
    phone_number: str
    role: Literal["doctor", "patient", "admin"]
    account_status: Literal["active", "suspended", "deactivated"]
    email_verified: bool
    created_at: datetime
    last_login: datetime | None


class AdminDoctorOut(AdminAccountOut):
    doctor: DoctorOut
    verification_notes: str | None = None


class AdminPatientOut(AdminAccountOut):
    patient: PatientOut


class DoctorPage(BaseModel):
    items: list[AdminDoctorOut]
    total: int
    page: int
    page_size: int


class PatientPage(BaseModel):
    items: list[AdminPatientOut]
    total: int
    page: int
    page_size: int


class _Reason(BaseModel):
    reason: str = Field(min_length=5, max_length=1000)

    @field_validator("reason")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if len(v) < 5:
            raise ValueError("Please document a reason (at least 5 characters)")
        return v


class DoctorStatusUpdate(_Reason):
    status: Literal["verified", "rejected", "suspended"]


class PatientStatusUpdate(_Reason):
    account_status: Literal["active", "suspended"]


class TrendPoint(BaseModel):
    period: str
    doctors: int
    patients: int


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    timestamp: datetime
    user_id: uuid.UUID | None
    actor_email: str | None
    actor_role: str | None
    event_type: str
    event_description: str
    target_user_id: uuid.UUID | None
    target_email: str | None
    previous_status: str | None
    new_status: str | None
    reason: str | None
    ip_address: str | None


class AdminDashboard(BaseModel):
    total_doctors: int
    total_patients: int
    pending_doctors: int
    verified_doctors: int
    rejected_doctors: int
    suspended_accounts: int
    registrations_30d: list[TrendPoint]
    recent_admin_activity: list[AuditLogOut]


class AuditLogPage(BaseModel):
    items: list[AuditLogOut]
    total: int
    page: int
    page_size: int
    available_event_types: list[str]


class SystemSettings(BaseModel):
    app_env: str
    access_token_minutes: int
    remember_me_days: int
    session_hours: int
    admin_session_hours: int
    password_reset_minutes: int
    smtp_configured: bool
    admin_mfa_required: bool
    my_mfa_enabled: bool
