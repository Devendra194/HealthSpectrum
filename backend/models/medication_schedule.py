"""Medicine schedules generated from prescriptions, patient dose logs and reminder preferences."""
from datetime import date, datetime
from typing import ClassVar

from pydantic import Field

from models.base import Document, utcnow


class MedicationSchedule(Document):
    collection: ClassVar[str] = "medication_schedules"

    prescription_id: str
    patient_id: str
    times: list[str]
    # [{"from": "YYYY-MM-DD", "times": [...]}] — earlier timings kept so past days are not rewritten
    time_history: list[dict] | None = None
    start_date: date
    end_date: date | None = None
    status: str = "active"  # active | inactive
    updated_by: str | None = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class DoseLog(Document):
    collection: ClassVar[str] = "dose_logs"

    schedule_id: str
    patient_id: str
    dose_date: date
    dose_time: str
    status: str  # taken | skipped | missed
    marked_at: datetime = Field(default_factory=utcnow)
    marked_by: str | None = None


class ReminderPreference(Document):
    """_id is the patient id (one preference document per patient)."""

    collection: ClassVar[str] = "reminder_preferences"

    patient_id: str
    enabled: bool = True
    lead_minutes: int = 30
    missed_window_minutes: int = 120
    updated_at: datetime = Field(default_factory=utcnow)
