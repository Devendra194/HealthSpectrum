"""Clinical Pydantic schemas."""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


# ── PGx rules ──────────────────────────────────────────────────────────────

class PgxRuleOut(BaseModel):
    model_config = {"from_attributes": True}

    id: uuid.UUID
    pair_number: int
    gene: str
    medication: str
    high_risk_marker: str
    clinical_impact: str
    alert_action: str
    risk_level: str
    source: str
    is_verified: bool


# ── Genetic markers ─────────────────────────────────────────────────────────

class GeneticMarkerIn(BaseModel):
    gene: str = Field(..., min_length=1, max_length=50)
    variant: str = Field(..., min_length=1, max_length=200)
    phenotype: str | None = None
    notes: str | None = None


class GeneticMarkerOut(BaseModel):
    model_config = {"from_attributes": True}

    id: uuid.UUID
    gene: str
    variant: str
    phenotype: str | None
    notes: str | None
    confirmed_by: uuid.UUID | None
    created_at: datetime
    updated_at: datetime


class SaveGeneticsRequest(BaseModel):
    markers: list[GeneticMarkerIn]


# ── Allergies ───────────────────────────────────────────────────────────────

class AllergyIn(BaseModel):
    allergen: str = Field(..., min_length=1, max_length=200)
    severity: Literal["mild", "moderate", "severe", "life_threatening", "unknown"] = "unknown"
    reaction: str | None = None


class AllergyOut(BaseModel):
    model_config = {"from_attributes": True}

    id: uuid.UUID
    allergen: str
    severity: str
    reaction: str | None
    confirmed_by: uuid.UUID | None
    created_at: datetime


class SaveAllergiesRequest(BaseModel):
    allergies: list[AllergyIn]


# ── Medications ──────────────────────────────────────────────────────────────

class MedicationIn(BaseModel):
    medication_name: str = Field(..., min_length=1, max_length=200)
    dosage: str | None = None
    status: Literal["active", "discontinued"] = "active"
    notes: str | None = None


class MedicationOut(BaseModel):
    model_config = {"from_attributes": True}

    id: uuid.UUID
    medication_name: str
    dosage: str | None
    status: str
    prescribing_doctor_id: uuid.UUID | None
    notes: str | None
    created_at: datetime


class SaveMedicationsRequest(BaseModel):
    medications: list[MedicationIn]


# ── Patient profile ──────────────────────────────────────────────────────────

class PatientProfileOut(BaseModel):
    patient_id: str           # UUID for real patients, "DEMO-N" for synthetic
    health_id: str            # QHS-XXXXX display ID
    name: str
    age: int
    sex: Literal["F", "M"]
    email: str | None
    phone: str | None
    blood_group: str | None
    date_of_birth: str | None
    city: str | None
    state: str | None
    conditions: list[str]
    genetic_status: str
    risk_status: str
    is_demo: bool
    genetic_markers: list[GeneticMarkerOut]
    allergies: list[AllergyOut]
    medications: list[MedicationOut]


# ── Patient list row ─────────────────────────────────────────────────────────

class PatientListRow(BaseModel):
    patient_id: str
    health_id: str
    name: str
    age: int
    sex: Literal["F", "M"]
    last_visit: str
    genetic_status: str
    risk_status: str
    conditions: list[str]
    is_demo: bool


# ── OCR ──────────────────────────────────────────────────────────────────────

class OcrMarker(BaseModel):
    gene: str
    variant: str
    phenotype: str | None = None
    source_text: str | None = None
    matched_rule: bool = False


class OcrResult(BaseModel):
    markers: list[OcrMarker]
    raw_text_preview: str
    parse_warnings: list[str]


# ── Compatibility check ───────────────────────────────────────────────────────

class CompatibilityRequest(BaseModel):
    patient_id: str
    medications: list[str] = Field(..., min_length=1)


class CompatibilityAlert(BaseModel):
    medication: str
    gene: str
    variant_in_patient: str | None   # None = gene not on record
    high_risk_marker: str
    alert_action: str
    clinical_impact: str
    risk_level: str
    source: str
    matched: bool   # True = patient has this gene; variant check is indicative
    insufficient_data: bool  # True = gene not found in patient markers at all


class AllergyAlert(BaseModel):
    medication: str
    allergen: str
    severity: str   # mild | moderate | severe | life_threatening | unknown
    reaction: str | None


class CompatibilityResult(BaseModel):
    patient_id: str
    medications_checked: list[str]
    alerts: list[CompatibilityAlert]
    allergy_alerts: list[AllergyAlert] = []
    no_data_medications: list[str]   # meds with zero pgx rules
    disclaimer: str = (
        "This is decision-support information only. "
        "It does not constitute a prescription or dose adjustment. "
        "Always apply clinical judgement."
    )
