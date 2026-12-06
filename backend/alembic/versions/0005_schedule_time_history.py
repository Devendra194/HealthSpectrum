"""0005 – Effective-dated schedule time history

Revision ID: 0005_schedule_time_history
Revises: 0004_medicine_schedule
Create Date: 2026-12-07
"""
import sqlalchemy as sa
from alembic import op

revision = "0005_schedule_time_history"
down_revision = "0004_medicine_schedule"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("medication_schedules", sa.Column("time_history", sa.JSON, nullable=True))


def downgrade() -> None:
    op.drop_column("medication_schedules", "time_history")
