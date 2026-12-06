"""0003 – Prescriptions and Clinical Alerts tables

Revision ID: 0003_prescriptions_alerts
Revises: 0002_clinical_data
Create Date: 2026-12-06
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision = "0003_prescriptions_alerts"
down_revision = "0002_clinical_data"
branch_labels = None
depends_on = None

UUID = pg.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "prescriptions",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("rx_number", sa.String(30), nullable=False, unique=True),
        sa.Column("patient_id", UUID, sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("doctor_id", UUID, sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("medication_name", sa.String(200), nullable=False),
        sa.Column("dosage", sa.String(100), nullable=True),
        sa.Column("instructions", sa.Text, nullable=True),
        sa.Column("start_date", sa.Date, nullable=True),
        sa.Column("end_date", sa.Date, nullable=True),
        sa.Column("refills_allowed", sa.SmallInteger, nullable=False, server_default="0"),
        sa.Column("refills_remaining", sa.SmallInteger, nullable=False, server_default="0"),
        sa.Column("status", sa.String(20), nullable=False, server_default="active"),
        sa.Column("notes", sa.Text, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_prescriptions_patient_id", "prescriptions", ["patient_id"])
    op.create_index("ix_prescriptions_doctor_id", "prescriptions", ["doctor_id"])
    op.create_index("ix_prescriptions_status", "prescriptions", ["status"])
    op.create_index("ix_prescriptions_rx_number", "prescriptions", ["rx_number"])

    op.create_table(
        "clinical_alerts",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("patient_id", UUID, sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("alert_type", sa.String(30), nullable=False),
        sa.Column("severity", sa.String(20), nullable=False),
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("detail", sa.Text, nullable=False),
        sa.Column("medication", sa.String(200), nullable=True),
        sa.Column("gene", sa.String(50), nullable=True),
        sa.Column("allergen", sa.String(200), nullable=True),
        sa.Column("high_risk_marker", sa.String(300), nullable=True),
        sa.Column("source", sa.String(100), nullable=True),
        sa.Column("dedup_key", sa.String(500), nullable=False, unique=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="active"),
        sa.Column("review_notes", sa.Text, nullable=True),
        sa.Column("reviewed_by", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_clinical_alerts_patient_id", "clinical_alerts", ["patient_id"])
    op.create_index("ix_clinical_alerts_alert_type", "clinical_alerts", ["alert_type"])
    op.create_index("ix_clinical_alerts_severity", "clinical_alerts", ["severity"])
    op.create_index("ix_clinical_alerts_status", "clinical_alerts", ["status"])
    op.create_index("ix_clinical_alerts_dedup_key", "clinical_alerts", ["dedup_key"])
    op.create_index("ix_clinical_alerts_created_at", "clinical_alerts", ["created_at"])


def downgrade() -> None:
    op.drop_table("clinical_alerts")
    op.drop_table("prescriptions")
