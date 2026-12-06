"""0006 – Doctor/patient care links (consent-based). Existing doctor/patient pairs are kept as approved.

Revision ID: 0006_care_links
Revises: 0005_schedule_time_history
Create Date: 2026-12-08
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision = "0006_care_links"
down_revision = "0005_schedule_time_history"
branch_labels = None
depends_on = None

UUID = pg.UUID(as_uuid=True)


def upgrade() -> None:
    op.create_table(
        "care_links",
        sa.Column("id", UUID, primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("doctor_id", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("patient_id", UUID, sa.ForeignKey("patients.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="pending"),
        sa.Column("requested_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("doctor_id", "patient_id", name="uq_care_link_pair"),
    )
    op.create_index("ix_care_links_doctor_id", "care_links", ["doctor_id"])
    op.create_index("ix_care_links_patient_id", "care_links", ["patient_id"])
    # Preserve current access: every existing doctor keeps every existing patient.
    op.execute("""
        INSERT INTO care_links (doctor_id, patient_id, status, responded_at)
        SELECT u.id, p.id, 'approved', now() FROM users u CROSS JOIN patients p WHERE u.role = 'doctor'
    """)


def downgrade() -> None:
    op.drop_table("care_links")
