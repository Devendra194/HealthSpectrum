"""admin role, doctor verification, audit logs, user settings

Revision ID: 0002_admin_panel
Revises: 0001_auth_tables
Create Date: 2026-01-02
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0002_admin_panel"
down_revision = "0001_auth_tables"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'admin'")

    op.add_column("users", sa.Column("verification_status", sa.String(20), nullable=False, server_default="not_required"))
    op.add_column("users", sa.Column("verification_note", sa.Text(), nullable=True))
    op.add_column("users", sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("verified_by", postgresql.UUID(as_uuid=True), nullable=True))
    op.add_column("users", sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("tokens_valid_after", sa.DateTime(timezone=True), nullable=True))
    op.create_check_constraint(
        "ck_users_verification_status", "users",
        "verification_status IN ('not_required','pending','approved','rejected')",
    )
    # Backfill: existing doctors are approved if active, otherwise pending.
    op.execute("UPDATE users SET verification_status = CASE WHEN is_active THEN 'approved' ELSE 'pending' END WHERE role = 'doctor'")
    op.create_index("ix_users_role_created", "users", ["role", "created_at"])

    op.create_table(
        "user_settings",
        sa.Column("user_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("notify_new_doctor", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("notify_security", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("notify_weekly_digest", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("session_timeout_minutes", sa.Integer(), nullable=False, server_default="60"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("session_timeout_minutes BETWEEN 15 AND 480", name="ck_user_settings_timeout"),
    )

    op.create_table(
        "audit_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("actor_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("actor_email", sa.String(255), nullable=True),
        sa.Column("actor_role", sa.String(20), nullable=True),
        sa.Column("action", sa.String(50), nullable=False),
        sa.Column("target_user_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("target_email", sa.String(255), nullable=True),
        sa.Column("details", postgresql.JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
        sa.Column("ip_address", sa.String(45), nullable=True),
    )
    op.create_index("ix_audit_logs_created_at", "audit_logs", ["created_at"])
    op.create_index("ix_audit_logs_actor_id", "audit_logs", ["actor_id"])
    op.create_index("ix_audit_logs_action", "audit_logs", ["action"])

    # Audit logs are append-only: reject UPDATE / DELETE at the database level.
    op.execute(
        """
        CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION 'audit_logs is append-only';
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    op.execute(
        "CREATE TRIGGER audit_logs_no_update_delete BEFORE UPDATE OR DELETE ON audit_logs "
        "FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();"
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS audit_logs_no_update_delete ON audit_logs")
    op.execute("DROP FUNCTION IF EXISTS audit_logs_immutable()")
    op.drop_table("audit_logs")
    op.drop_table("user_settings")
    op.drop_index("ix_users_role_created", table_name="users")
    op.drop_constraint("ck_users_verification_status", "users")
    for col in ("tokens_valid_after", "last_login_at", "verified_by", "verified_at", "verification_note", "verification_status"):
        op.drop_column("users", col)
    # Note: PostgreSQL cannot drop an enum value; 'admin' stays in user_role.
