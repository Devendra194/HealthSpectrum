"""Prescription — formal Rx records issued by doctors."""
from datetime import date, datetime
from typing import ClassVar

from pydantic import Field

from models.base import Document, utcnow


class Prescription(Document):
    collection: ClassVar[str] = "prescriptions"

    rx_number: str
    patient_id: str
    doctor_id: str
    medication_name: str
    dosage: str | None = None
    instructions: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    refills_allowed: int = 0
    refills_remaining: int = 0
    status: str = "active"  # active | completed | cancelled
    notes: str | None = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)
