from datetime import datetime
from typing import ClassVar

from pydantic import Field

from models.base import Document, utcnow


class AuditLog(Document):
    """Append-only (the app never updates or deletes these). user_id = the acting user."""

    collection: ClassVar[str] = "audit_logs"

    user_id: str | None = None
    event_type: str
    event_description: str
    timestamp: datetime = Field(default_factory=utcnow)
    actor_email: str | None = None
    actor_role: str | None = None
    target_user_id: str | None = None
    target_email: str | None = None
    previous_status: str | None = None
    new_status: str | None = None
    reason: str | None = None
    ip_address: str | None = None
