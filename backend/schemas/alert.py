"""Pydantic schemas for clinical alerts."""
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel


class AlertOut(BaseModel):
    id: str
    patient_id: str
    patient_name: str
    patient_health_id: str
    alert_type: str          # allergy_drug | pgx_gene_drug
    severity: str            # critical | warning | info
    title: str
    detail: str
    medication: str | None
    gene: str | None
    allergen: str | None
    high_risk_marker: str | None
    source: str | None
    status: str              # active | reviewed | dismissed
    review_notes: str | None
    reviewed_by_name: str | None
    reviewed_at: str | None
    created_at: str

    model_config = {"from_attributes": True}


class ReviewRequest(BaseModel):
    notes: str | None = None


class SyncResult(BaseModel):
    new_alerts: int
    total_active: int
    message: str
