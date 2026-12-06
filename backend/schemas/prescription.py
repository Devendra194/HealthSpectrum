"""Pydantic schemas for prescriptions."""
from __future__ import annotations

import uuid
from datetime import date, datetime

from pydantic import BaseModel, field_validator


class PrescriptionCreate(BaseModel):
    medication_name: str
    dosage: str | None = None
    instructions: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    refills_allowed: int = 0
    notes: str | None = None

    @field_validator("medication_name")
    @classmethod
    def name_not_empty(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("medication_name cannot be blank")
        return v.strip()


class PrescriptionUpdate(BaseModel):
    status: str | None = None          # active | completed | cancelled
    dosage: str | None = None
    instructions: str | None = None
    end_date: date | None = None
    notes: str | None = None
    refills_remaining: int | None = None
    schedule_times: list[str] | None = None


class PrescriptionOut(BaseModel):
    id: str
    rx_number: str
    patient_id: str
    patient_name: str
    doctor_id: str
    doctor_name: str
    medication_name: str
    dosage: str | None
    instructions: str | None
    start_date: str | None
    end_date: str | None
    refills_allowed: int
    refills_remaining: int
    status: str
    notes: str | None
    created_at: str

    model_config = {"from_attributes": True}
