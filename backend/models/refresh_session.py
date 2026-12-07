from datetime import datetime
from typing import ClassVar

from pydantic import Field

from models.base import Document, utcnow


class RefreshSession(Document):
    """One document per issued refresh token (only its SHA-256 hash). Rotation keeps the family and absolute expiry."""

    collection: ClassVar[str] = "refresh_sessions"

    user_id: str
    family_id: str
    refresh_token_hash: str
    remember_me: bool = False
    expires_at: datetime
    revoked_at: datetime | None = None
    created_at: datetime = Field(default_factory=utcnow)
