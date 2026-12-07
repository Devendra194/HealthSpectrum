from datetime import date, datetime

from pydantic import Field

from models.base import Embedded, new_id, utcnow


class Patient(Embedded):
    id: str = Field(default_factory=new_id)
    user_id: str
    health_id: str
    date_of_birth: date | None = None
    gender: str | None = None
    blood_group: str | None = None
    emergency_contact: str | None = None
    city: str | None = None
    state: str | None = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
