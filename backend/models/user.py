import enum
from datetime import datetime
from typing import ClassVar

from pydantic import Field

from models.base import Document, utcnow
from models.doctor import Doctor
from models.patient import Patient


class UserRole(str, enum.Enum):
    doctor = "doctor"
    patient = "patient"
    admin = "admin"


class AccountStatus(str, enum.Enum):
    active = "active"
    suspended = "suspended"
    deactivated = "deactivated"


class User(Document):
    """Doctor / patient profiles are embedded (one-to-one) so a user loads in a single read."""

    collection: ClassVar[str] = "users"

    full_name: str
    email: str
    phone_number: str
    password_hash: str
    role: UserRole
    account_status: AccountStatus = AccountStatus.active
    email_verified: bool = False
    mfa_secret: str | None = None
    mfa_enabled: bool = False
    tokens_valid_after: datetime | None = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
    last_login: datetime | None = None
    doctor: Doctor | None = None
    patient: Patient | None = None
