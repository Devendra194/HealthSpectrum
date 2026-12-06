"""0004 – Medicine schedules, dose logs, reminder preferences

Revision ID: 0004_medicine_schedule
Revises: 0003_prescriptions_alerts
Create Date: 2026-12-07
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision = "0004_medicine_schedule"
down_revision = "0003_prescriptions_alerts"
branch_labels = None
depends_on = None

UUID = pg.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "medication_schedules",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("prescription_id", UUID, sa.ForeignKey("prescriptions.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("patient_id", UUID, sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("times", sa.JSON, nullable=False),
        sa.Column("start_date", sa.Date, nullable=False),
        sa.Column("end_date", sa.Date, nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="active"),
        sa.Column("updated_by", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_medication_schedules_patient_id", "medication_schedules", ["patient_id"])
    op.create_table(
        "dose_logs",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("schedule_id", UUID, sa.ForeignKey("medication_schedules.id", ondelete="CASCADE"), nullable=False),
        sa.Column("patient_id", UUID, sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("dose_date", sa.Date, nullable=False),
        sa.Column("dose_time", sa.String(5), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("marked_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("marked_by", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.UniqueConstraint("schedule_id", "dose_date", "dose_time", name="uq_dose_slot"),
    )
    op.create_index("ix_dose_logs_schedule_id", "dose_logs", ["schedule_id"])
    op.create_index("ix_dose_logs_patient_id", "dose_logs", ["patient_id"])
    op.create_table(
        "reminder_preferences",
        sa.Column("patient_id", UUID, sa.ForeignKey("patients.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("enabled", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("lead_minutes", sa.SmallInteger, nullable=False, server_default="30"),
        sa.Column("missed_window_minutes", sa.SmallInteger, nullable=False, server_default="120"),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("reminder_preferences")
    op.drop_table("dose_logs")
    op.drop_table("medication_schedules")
