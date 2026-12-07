from datetime import datetime
from typing import ClassVar

from pydantic import Field

from models.base import Document, utcnow


class PasswordResetToken(Document):
    """Only the SHA-256 hash is stored; the raw token lives in the emailed link. Single use."""

    collection: ClassVar[str] = "password_reset_tokens"

    user_id: str
    token_hash: str
    expires_at: datetime
    used_at: datetime | None = None
    created_at: datetime = Field(default_factory=utcnow)
