"""Clinical data models: PGx rules, patient genetic markers, allergies, medications."""
import uuid
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from core.database import Base


class PgxRule(Base):
    __tablename__ = "pgx_rules"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    pair_number: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    gene: Mapped[str] = mapped_column(sa.String(50), nullable=False, index=True)
    medication: Mapped[str] = mapped_column(sa.String(200), nullable=False, index=True)
    high_risk_marker: Mapped[str] = mapped_column(sa.String(300), nullable=False)
    clinical_impact: Mapped[str] = mapped_column(sa.Text, nullable=False)
    alert_action: Mapped[str] = mapped_column(sa.String(100), nullable=False)
    # contraindicated | high | moderate | low | informational
    risk_level: Mapped[str] = mapped_column(sa.String(20), nullable=False)
    source: Mapped[str] = mapped_column(sa.String(100), nullable=False, server_default="CPIC/PharmGKB")
    is_verified: Mapped[bool] = mapped_column(sa.Boolean, nullable=False, server_default=sa.true())
    created_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), server_default=sa.func.now())


class PatientGeneticMarker(Base):
    __tablename__ = "patient_genetic_markers"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True
    )
    gene: Mapped[str] = mapped_column(sa.String(50), nullable=False)
    variant: Mapped[str] = mapped_column(sa.String(200), nullable=False)
    phenotype: Mapped[str | None] = mapped_column(sa.String(100), nullable=True)
    notes: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    confirmed_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), server_default=sa.func.now())
    updated_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), onupdate=sa.func.now()
    )


class PatientAllergy(Base):
    __tablename__ = "patient_allergies"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True
    )
    allergen: Mapped[str] = mapped_column(sa.String(200), nullable=False)
    # mild | moderate | severe | life_threatening | unknown
    severity: Mapped[str] = mapped_column(sa.String(20), nullable=False, server_default="unknown")
    reaction: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    confirmed_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), server_default=sa.func.now())


class PatientMedication(Base):
    __tablename__ = "patient_medications"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True
    )
    medication_name: Mapped[str] = mapped_column(sa.String(200), nullable=False)
    dosage: Mapped[str | None] = mapped_column(sa.String(100), nullable=True)
    # active | discontinued
    status: Mapped[str] = mapped_column(sa.String(20), nullable=False, server_default="active")
    prescribing_doctor_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    notes: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), server_default=sa.func.now())
