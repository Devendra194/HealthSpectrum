import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict


class DoctorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    medical_registration_number: str
    medical_council: str
    qualification: str
    specialization: str
    hospital_name: str
    years_of_experience: int
    city: str
    state: str
    verification_status: Literal["pending", "verified", "rejected", "suspended"]
    verified_at: datetime | None
    created_at: datetime
    updated_at: datetime
