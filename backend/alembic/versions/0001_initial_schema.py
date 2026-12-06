"""QHS initial schema: users, doctors, patients, refresh_sessions, password_reset_tokens, audit_logs

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-06
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None

UUID = pg.UUID(as_uuid=True)


def _ts(name: str, nullable: bool = False, default: bool = True) -> sa.Column:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable, server_default=sa.func.now() if default else None)


def upgrade() -> None:
    user_role = pg.ENUM("doctor", "patient", "admin", name="user_role", create_type=False)
    account_status = pg.ENUM("active", "suspended", "deactivated", name="account_status", create_type=False)
    verification_status = pg.ENUM("pending", "verified", "rejected", "suspended", name="verification_status", create_type=False)
    for e in (user_role, account_status, verification_status):
        e.create(op.get_bind(), checkfirst=True)

    op.create_table(
        "users",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("full_name", sa.String(100), nullable=False),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("phone_number", sa.String(20), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("role", user_role, nullable=False),
        sa.Column("account_status", account_status, nullable=False, server_default="active"),
        sa.Column("email_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("mfa_secret", sa.String(64), nullable=True),
        sa.Column("mfa_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("tokens_valid_after", sa.DateTime(timezone=True), nullable=True),
        _ts("created_at"), _ts("updated_at"), _ts("last_login", nullable=True, default=False),
        sa.UniqueConstraint("email", name="uq_users_email"),
        sa.CheckConstraint("email = lower(email)", name="ck_users_email_lowercase"),
        sa.CheckConstraint("char_length(full_name) >= 2", name="ck_users_full_name_len"),
    )
    op.create_index("ix_users_role", "users", ["role"])
    op.create_index("ix_users_account_status", "users", ["account_status"])
    op.create_index("ix_users_role_created", "users", ["role", "created_at"])

    op.create_table(
        "doctors",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("user_id", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("medical_registration_number", sa.String(50), nullable=False),
        sa.Column("medical_council", sa.String(150), nullable=False),
        sa.Column("qualification", sa.String(150), nullable=False),
        sa.Column("specialization", sa.String(150), nullable=False),
        sa.Column("hospital_name", sa.String(200), nullable=False),
        sa.Column("years_of_experience", sa.Integer(), nullable=False),
        sa.Column("city", sa.String(100), nullable=False),
        sa.Column("state", sa.String(100), nullable=False),
        sa.Column("verification_status", verification_status, nullable=False, server_default="pending"),
        sa.Column("verification_notes", sa.Text(), nullable=True),
        sa.Column("verified_by", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        _ts("created_at"), _ts("updated_at"),
        sa.UniqueConstraint("user_id", name="uq_doctors_user_id"),
        sa.CheckConstraint("years_of_experience BETWEEN 0 AND 70", name="ck_doctors_experience"),
    )
    op.create_index("ix_doctors_medical_registration_number", "doctors", ["medical_registration_number"])
    op.create_index("ix_doctors_verification_status", "doctors", ["verification_status"])

    op.execute("CREATE SEQUENCE IF NOT EXISTS patient_health_id_seq START WITH 100 INCREMENT BY 1")
    op.create_table(
        "patients",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("user_id", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("health_id", sa.String(20), nullable=False),
        sa.Column("date_of_birth", sa.Date(), nullable=True),
        sa.Column("gender", sa.String(20), nullable=True),
        sa.Column("blood_group", sa.String(5), nullable=True),
        sa.Column("emergency_contact", sa.String(100), nullable=True),
        sa.Column("city", sa.String(100), nullable=True),
        sa.Column("state", sa.String(100), nullable=True),
        _ts("created_at"), _ts("updated_at"),
        sa.UniqueConstraint("user_id", name="uq_patients_user_id"),
        sa.UniqueConstraint("health_id", name="uq_patients_health_id"),
        sa.CheckConstraint("health_id ~ '^QHS-[0-9]{5,}$'", name="ck_patients_health_id_format"),
        sa.CheckConstraint("blood_group IS NULL OR blood_group IN ('A+','A-','B+','B-','AB+','AB-','O+','O-')", name="ck_patients_blood_group"),
    )

    op.create_table(
        "refresh_sessions",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("user_id", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("family_id", UUID, nullable=False),
        sa.Column("refresh_token_hash", sa.String(64), nullable=False),
        sa.Column("remember_me", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        _ts("created_at"),
        sa.UniqueConstraint("refresh_token_hash", name="uq_refresh_sessions_token_hash"),
    )
    op.create_index("ix_refresh_sessions_user_id", "refresh_sessions", ["user_id"])
    op.create_index("ix_refresh_sessions_family_id", "refresh_sessions", ["family_id"])

    op.create_table(
        "password_reset_tokens",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("user_id", UUID, sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        _ts("created_at"),
        sa.UniqueConstraint("token_hash", name="uq_password_reset_tokens_token_hash"),
    )
    op.create_index("ix_password_reset_tokens_user_id", "password_reset_tokens", ["user_id"])

    op.create_table(
        "audit_logs",
        sa.Column("id", UUID, primary_key=True),
        sa.Column("user_id", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("event_type", sa.String(50), nullable=False),
        sa.Column("event_description", sa.Text(), nullable=False),
        _ts("timestamp"),
        sa.Column("actor_email", sa.String(255), nullable=True),
        sa.Column("actor_role", sa.String(20), nullable=True),
        sa.Column("target_user_id", UUID, sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("target_email", sa.String(255), nullable=True),
        sa.Column("previous_status", sa.String(30), nullable=True),
        sa.Column("new_status", sa.String(30), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("ip_address", sa.String(45), nullable=True),
    )
    for col in ("user_id", "event_type", "timestamp", "target_user_id"):
        op.create_index(f"ix_audit_logs_{col}", "audit_logs", [col])
    # Append-only: reject UPDATE/DELETE. ON DELETE SET NULL from users is allowed through (pg_trigger_depth > 0).
    op.execute("""
        CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS trigger AS $$
        BEGIN
            IF TG_OP = 'UPDATE' AND pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
            RAISE EXCEPTION 'audit_logs is append-only';
        END;
        $$ LANGUAGE plpgsql;
    """)
    op.execute("CREATE TRIGGER audit_logs_no_update_delete BEFORE UPDATE OR DELETE ON audit_logs "
               "FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();")


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS audit_logs_no_update_delete ON audit_logs")
    op.execute("DROP FUNCTION IF EXISTS audit_logs_immutable()")
    for t in ("audit_logs", "password_reset_tokens", "refresh_sessions", "patients", "doctors", "users"):
        op.drop_table(t)
    op.execute("DROP SEQUENCE IF EXISTS patient_health_id_seq")
    for e in ("verification_status", "account_status", "user_role"):
        op.execute(f"DROP TYPE IF EXISTS {e}")
