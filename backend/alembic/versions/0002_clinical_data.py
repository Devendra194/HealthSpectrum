"""0002 – Clinical data tables: pgx_rules, patient_genetic_markers, patient_allergies, patient_medications

Revision ID: 0002_clinical_data
Revises: 0001_initial_schema
Create Date: 2026-12-06
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision = "0002_clinical_data"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None

UUID = pg.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "pgx_rules",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("pair_number", sa.Integer, nullable=False),
        sa.Column("gene", sa.String(50), nullable=False),
        sa.Column("medication", sa.String(200), nullable=False),
        sa.Column("high_risk_marker", sa.String(300), nullable=False),
        sa.Column("clinical_impact", sa.Text, nullable=False),
        sa.Column("alert_action", sa.String(100), nullable=False),
        sa.Column("risk_level", sa.String(20), nullable=False),
        sa.Column("source", sa.String(100), nullable=False, server_default="CPIC/PharmGKB"),
        sa.Column("is_verified", sa.Boolean, nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_pgx_rules_gene", "pgx_rules", ["gene"])
    op.create_index("ix_pgx_rules_medication", "pgx_rules", ["medication"])

    op.create_table(
        "patient_genetic_markers",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("patient_id", UUID, sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("gene", sa.String(50), nullable=False),
        sa.Column("variant", sa.String(200), nullable=False),
        sa.Column("phenotype", sa.String(100), nullable=True),
        sa.Column("notes", sa.Text, nullable=True),
        sa.Column("confirmed_by", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), onupdate=sa.func.now()),
    )
    op.create_index("ix_pgm_patient_id", "patient_genetic_markers", ["patient_id"])

    op.create_table(
        "patient_allergies",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("patient_id", UUID, sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("allergen", sa.String(200), nullable=False),
        sa.Column("severity", sa.String(20), nullable=False, server_default="unknown"),
        sa.Column("reaction", sa.Text, nullable=True),
        sa.Column("confirmed_by", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_pa_patient_id", "patient_allergies", ["patient_id"])

    op.create_table(
        "patient_medications",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("patient_id", UUID, sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("medication_name", sa.String(200), nullable=False),
        sa.Column("dosage", sa.String(100), nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="active"),
        sa.Column("prescribing_doctor_id", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("notes", sa.Text, nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_pm_patient_id", "patient_medications", ["patient_id"])


def downgrade() -> None:
    op.drop_table("patient_medications")
    op.drop_table("patient_allergies")
    op.drop_table("patient_genetic_markers")
    op.drop_table("pgx_rules")
