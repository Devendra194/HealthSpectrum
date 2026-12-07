"""Doctor <-> patient care links, created by Health ID lookup and approved by the patient."""
from datetime import datetime
from typing import ClassVar

from pydantic import Field

from models.base import Document, utcnow


class CareLink(Document):
    collection: ClassVar[str] = "care_links"

    doctor_id: str
    patient_id: str
    status: str = "pending"  # pending | approved | declined
    requested_at: datetime = Field(default_factory=utcnow)
    responded_at: datetime | None = None
