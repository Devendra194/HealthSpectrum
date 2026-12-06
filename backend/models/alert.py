"""ClinicalAlert model — generated from allergy/PGx screening, stored for review."""
from __future__ import annotations

import uuid
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from core.database import Base


class ClinicalAlert(Base):
    __tablename__ = "clinical_alerts"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("patients.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )

    # allergy_drug | pgx_gene_drug
    alert_type: Mapped[str] = mapped_column(sa.String(30), nullable=False, index=True)

    # critical | warning | info
    severity: Mapped[str] = mapped_column(sa.String(20), nullable=False, index=True)

    title: Mapped[str] = mapped_column(sa.String(300), nullable=False)
    detail: Mapped[str] = mapped_column(sa.Text, nullable=False)

    medication: Mapped[str | None] = mapped_column(sa.String(200), nullable=True)
    gene: Mapped[str | None] = mapped_column(sa.String(50), nullable=True)
    allergen: Mapped[str | None] = mapped_column(sa.String(200), nullable=True)
    high_risk_marker: Mapped[str | None] = mapped_column(sa.String(300), nullable=True)
    source: Mapped[str | None] = mapped_column(sa.String(100), nullable=True)

    # Unique key — prevents duplicate alerts on re-sync
    dedup_key: Mapped[str] = mapped_column(sa.String(500), nullable=False, unique=True, index=True)

    # active | reviewed | dismissed
    status: Mapped[str] = mapped_column(sa.String(20), nullable=False, server_default="active", index=True)
    review_notes: Mapped[str | None] = mapped_column(sa.Text, nullable=True)
    reviewed_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(sa.DateTime(timezone=True), nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now(), index=True
    )
