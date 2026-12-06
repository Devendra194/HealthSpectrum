"""Prescription model — formal Rx records issued by doctors."""
from __future__ import annotations

import uuid
from datetime import date, datetime

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from core.database import Base


class Prescription(Base):
    __tablename__ = "prescriptions"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    rx_number: Mapped[str] = mapped_column(sa.String(30), nullable=False, unique=True, index=True)

    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("patients.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    doctor_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False, index=True,
    )

    medication_name: Mapped[str] = mapped_column(sa.String(200), nullable=False)
    dosage: Mapped[str | None] = mapped_column(sa.String(100), nullable=True)
    instructions: Mapped[str | None] = mapped_column(sa.Text, nullable=True)

    start_date: Mapped[date | None] = mapped_column(sa.Date, nullable=True)
    end_date: Mapped[date | None] = mapped_column(sa.Date, nullable=True)

    refills_allowed: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False, server_default="0")
    refills_remaining: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False, server_default="0")

    # active | completed | cancelled
    status: Mapped[str] = mapped_column(sa.String(20), nullable=False, server_default="active", index=True)
    notes: Mapped[str | None] = mapped_column(sa.Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), nullable=False,
        server_default=sa.func.now(), onupdate=sa.func.now(),
    )
