"""QHS administrator CLI (run from backend/). The ONLY way to create admin accounts.

  python manage.py create-admin ops@example.org --name "Ops Admin" --phone "+15550100000"   # prompts for password
  python manage.py enable-admin-mfa ops@example.org        # prints a TOTP secret / otpauth URI for an authenticator app
  python manage.py set-doctor-status dr@example.org verified --reason "Registration checked with council"
  python manage.py list-users
"""
import asyncio
import getpass
import sys

import pyotp
import typer
from sqlalchemy import select

from core.database import SessionLocal, engine
from core.security import hash_password
from models import AccountStatus, User, UserRole, VerificationStatus
from schemas.auth import clean_name, clean_phone, validate_password_strength
from services.audit_service import record_audit
from services.auth_service import revoke_all_sessions

cli = typer.Typer(help="QHS admin commands")


def _run(coro) -> None:
    async def wrapper():
        try:
            await coro
        finally:
            await engine.dispose()
    asyncio.run(wrapper())


def _read_password() -> str:
    if not sys.stdin.isatty():
        pw = sys.stdin.readline().rstrip("\n")
    else:
        pw = getpass.getpass("Admin password: ")
        if pw != getpass.getpass("Repeat password: "):
            typer.echo("Passwords do not match")
            raise typer.Exit(1)
    try:
        return validate_password_strength(pw)
    except ValueError as e:
        typer.echo(str(e))
        raise typer.Exit(1)


@cli.command("create-admin")
def create_admin(email: str, name: str = typer.Option(...), phone: str = typer.Option(...)):
    """Create an administrator. Password is read from the TTY (or one line of stdin), never from arguments."""
    email = email.strip().lower()
    password = _read_password()

    async def go():
        async with SessionLocal() as db:
            if await db.scalar(select(User.id).where(User.email == email)):
                typer.echo(f"{email} already exists; not changed")
                raise typer.Exit(1)
            user = User(full_name=clean_name(name), email=email, phone_number=clean_phone(phone), role=UserRole.admin,
                        password_hash=hash_password(password), account_status=AccountStatus.active, email_verified=True)
            db.add(user)
            await db.flush()
            record_audit(db, event_type="admin.created", description="Administrator created via server CLI", actor=None, target=user)
            await db.commit()
            typer.echo(f"Admin {email} created. Sign in at /qhs-control/login")
    _run(go())


@cli.command("enable-admin-mfa")
def enable_admin_mfa(email: str):
    async def go():
        async with SessionLocal() as db:
            user = await db.scalar(select(User).where(User.email == email.strip().lower()))
            if user is None or user.role != UserRole.admin:
                typer.echo("No admin with that email")
                raise typer.Exit(1)
            secret = pyotp.random_base32()
            user.mfa_secret, user.mfa_enabled = secret, True
            await revoke_all_sessions(db, user)
            record_audit(db, event_type="admin.mfa_enabled", description="TOTP MFA enabled via server CLI", actor=None, target=user)
            await db.commit()
            typer.echo(f"Add this to your authenticator app (shown once):\nsecret: {secret}\n"
                       f"uri: {pyotp.TOTP(secret).provisioning_uri(name=user.email, issuer_name='QHS Admin')}")
    _run(go())


@cli.command("set-doctor-status")
def set_doctor_status(email: str, status: str, reason: str = typer.Option(...)):
    if status not in {s.value for s in VerificationStatus}:
        typer.echo("status must be pending|verified|rejected|suspended")
        raise typer.Exit(1)

    async def go():
        async with SessionLocal() as db:
            user = await db.scalar(select(User).where(User.email == email.strip().lower()))
            if user is None or user.doctor is None:
                typer.echo("No doctor with that email")
                raise typer.Exit(1)
            prev = user.doctor.verification_status.value
            user.doctor.verification_status = VerificationStatus(status)
            user.doctor.verification_notes = reason
            user.account_status = AccountStatus.suspended if status == "suspended" else AccountStatus.active
            if status == "suspended":
                await revoke_all_sessions(db, user)
            record_audit(db, event_type=f"doctor.{status}", description="Doctor status changed via server CLI", actor=None,
                         target=user, previous_status=prev, new_status=status, reason=reason)
            await db.commit()
            typer.echo(f"{email}: {prev} -> {status}")
    _run(go())


@cli.command("list-users")
def list_users():
    async def go():
        async with SessionLocal() as db:
            for u in (await db.scalars(select(User).order_by(User.created_at))).all():
                extra = u.doctor.verification_status.value if u.doctor else (u.patient.health_id if u.patient else "")
                typer.echo(f"{u.email:40} {u.role.value:8} {u.account_status.value:10} {extra}")
    _run(go())


if __name__ == "__main__":
    cli()
