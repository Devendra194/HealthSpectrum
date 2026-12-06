"""Medicine schedules generated from prescriptions, patient dose logs and reminder preferences."""
from __future__ import annotations

import uuid
from datetime import date, datetime

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from core.database import Base


class MedicationSchedule(Base):
    __tablename__ = "medication_schedules"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    prescription_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("prescriptions.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True
    )
    times: Mapped[list] = mapped_column(sa.JSON, nullable=False)
    # [{"from": "YYYY-MM-DD", "times": [...]}] — earlier timings kept so past days are not rewritten
    time_history: Mapped[list | None] = mapped_column(sa.JSON, nullable=True)
    start_date: Mapped[date] = mapped_column(sa.Date, nullable=False)
    end_date: Mapped[date | None] = mapped_column(sa.Date, nullable=True)
    # active | inactive
    status: Mapped[str] = mapped_column(sa.String(20), nullable=False, server_default="active")
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), server_default=sa.func.now())
    updated_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), onupdate=sa.func.now()
    )


class DoseLog(Base):
    __tablename__ = "dose_logs"
    __table_args__ = (sa.UniqueConstraint("schedule_id", "dose_date", "dose_time", name="uq_dose_slot"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    schedule_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("medication_schedules.id", ondelete="CASCADE"), nullable=False, index=True
    )
    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False, index=True
    )
    dose_date: Mapped[date] = mapped_column(sa.Date, nullable=False)
    dose_time: Mapped[str] = mapped_column(sa.String(5), nullable=False)
    # taken | skipped | missed
    status: Mapped[str] = mapped_column(sa.String(20), nullable=False)
    marked_at: Mapped[datetime] = mapped_column(sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())
    marked_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class ReminderPreference(Base):
    __tablename__ = "reminder_preferences"

    patient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), sa.ForeignKey("patients.id", ondelete="CASCADE"), primary_key=True
    )
    enabled: Mapped[bool] = mapped_column(sa.Boolean, nullable=False, server_default=sa.true())
    lead_minutes: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False, server_default="30")
    missed_window_minutes: Mapped[int] = mapped_column(sa.SmallInteger, nullable=False, server_default="120")
    updated_at: Mapped[datetime] = mapped_column(
        sa.DateTime(timezone=True), server_default=sa.func.now(), onupdate=sa.func.now()
    )
