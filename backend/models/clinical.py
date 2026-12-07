"""Clinical data documents: PGx rules, patient genetic markers, allergies, medications."""
from datetime import datetime
from typing import ClassVar

from pydantic import Field

from models.base import Document, utcnow


class PgxRule(Document):
    collection: ClassVar[str] = "pgx_rules"

    pair_number: int
    gene: str
    medication: str
    high_risk_marker: str
    clinical_impact: str
    alert_action: str
    risk_level: str  # contraindicated | high | moderate | low | informational
    source: str = "CPIC/PharmGKB"
    is_verified: bool = True
    created_at: datetime = Field(default_factory=utcnow)


class PatientGeneticMarker(Document):
    collection: ClassVar[str] = "patient_genetic_markers"

    patient_id: str
    gene: str
    variant: str
    phenotype: str | None = None
    notes: str | None = None
    confirmed_by: str | None = None
    created_at: datetime = Field(default_factory=utcnow)
    updated_at: datetime = Field(default_factory=utcnow)


class PatientAllergy(Document):
    collection: ClassVar[str] = "patient_allergies"

    patient_id: str
    allergen: str
    severity: str = "unknown"  # mild | moderate | severe | life_threatening | unknown
    reaction: str | None = None
    confirmed_by: str | None = None
    created_at: datetime = Field(default_factory=utcnow)


class PatientMedication(Document):
    collection: ClassVar[str] = "patient_medications"

    patient_id: str
    medication_name: str
    dosage: str | None = None
    status: str = "active"  # active | discontinued
    prescribing_doctor_id: str | None = None
    notes: str | None = None
    created_at: datetime = Field(default_factory=utcnow)
