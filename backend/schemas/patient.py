import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict


class PatientOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    health_id: str
    date_of_birth: date | None
    gender: str | None
    blood_group: str | None
    emergency_contact: str | None
    city: str | None
    state: str | None
    created_at: datetime
    updated_at: datetime
