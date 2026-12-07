import enum
from datetime import datetime

from pydantic import Field

from models.base import Embedded, new_id, utcnow


class VerificationStatus(str, enum.Enum):
    pending = "pending"
    verified = "verified"
    rejected = "rejected"
    suspended = "suspended"


class Doctor(Embedded):
    id: str = Field(default_factory=new_id)
    user_id: str
    medical_registration_number: str
    medical_council: str
    qualification: str
    specialization: str
    hospital_name: str
    years_of_experience: int = Field(ge=0, le=70)
    city: str
    state: str
    verification_status: VerificationStatus = VerificationStatus.pending
    verification_notes: str | None = None
    verified_by: str | None = None
    verified_at: datetime | None = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
