"""ClinicalAlert — generated from allergy/PGx screening, stored for review."""
from datetime import datetime
from typing import ClassVar

from pydantic import Field

from models.base import Document, utcnow


class ClinicalAlert(Document):
    collection: ClassVar[str] = "clinical_alerts"

    patient_id: str
    alert_type: str  # allergy_drug | pgx_gene_drug
    severity: str  # critical | warning | info
    title: str
    detail: str
    medication: str | None = None
    gene: str | None = None
    allergen: str | None = None
    high_risk_marker: str | None = None
    source: str | None = None
    dedup_key: str  # unique index prevents duplicate alerts on re-sync
    status: str = "active"  # active | reviewed | dismissed | resolved
    review_notes: str | None = None
    reviewed_by: str | None = None
    reviewed_at: datetime | None = None
    created_at: datetime = Field(default_factory=utcnow)
