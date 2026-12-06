"""Admin CLI (run from /app/backend).

  python manage.py create-admin admin@example.com --name "Ops Admin" --phone "+1 555 000 0000"
      # creates an admin with NO usable password and emails/prints a one-time set-password link
  python manage.py admin-link admin@example.com    # issue a fresh set-password link for an admin

  python manage.py approve-doctor dr.someone@example.com     # activate a pending doctor
  python manage.py deactivate-user someone@example.com
  python manage.py list-users
"""
import asyncio

import typer
from sqlalchemy import select

import secrets
import uuid

from core.database import SessionLocal, engine
from core.security import hash_password
from models.user import User, UserRole, UserSettings
from services.accounts import deliver_password_email, issue_password_link, record_audit

LINK_MINUTES = 24 * 60

cli = typer.Typer(help="QHS admin commands")


async def _set_active(email: str, active: bool, doctor_only: bool) -> None:
    async with SessionLocal() as db:
        user = await db.scalar(select(User).where(User.email == email.strip().lower()))
        if user is None:
            typer.echo(f"No user with email {email}")
            raise typer.Exit(1)
        if doctor_only and user.role != UserRole.doctor:
            typer.echo(f"{email} is not a doctor account")
            raise typer.Exit(1)
        user.is_active = active
        if doctor_only:
            from datetime import datetime, timezone
            user.verification_status = "approved"
            user.verified_at = datetime.now(timezone.utc)
            record_audit(db, action="doctor.approved", actor=None, target=user, details={"via": "cli"})
        else:
            record_audit(db, action="user.activated" if active else "user.deactivated", actor=None, target=user, details={"via": "cli"})
        await db.commit()
        typer.echo(f"{email}: is_active={active}")
    await engine.dispose()


@cli.command("approve-doctor")
def approve_doctor(email: str):
    asyncio.run(_set_active(email, True, doctor_only=True))


@cli.command("deactivate-user")
def deactivate_user(email: str):
    asyncio.run(_set_active(email, False, doctor_only=False))


async def _admin_link(email: str, create: bool, name: str, phone: str) -> None:
    email = email.strip().lower()
    async with SessionLocal() as db:
        user = await db.scalar(select(User).where(User.email == email))
        if create:
            if user is not None:
                typer.echo(f"{email} already exists (role={user.role.value}); not changed")
                raise typer.Exit(1)
            user = User(id=uuid.uuid4(), full_name=name, email=email, phone=phone, role=UserRole.admin, is_active=True,
                        password_hash=hash_password(secrets.token_urlsafe(32)), verification_status="not_required")
            db.add(user)
            await db.flush()
            db.add(UserSettings(user_id=user.id))
            record_audit(db, action="user.created", actor=None, target=user, details={"role": "admin", "via": "cli"})
        elif user is None or user.role != UserRole.admin:
            typer.echo(f"No admin account with email {email}")
            raise typer.Exit(1)
        url = await issue_password_link(db, user, LINK_MINUTES)
        await db.commit()
        await deliver_password_email(user.email, user.full_name, url, LINK_MINUTES)
        typer.echo(f"Set-password link for {email} (valid 24h, single use):\n{url}")
    await engine.dispose()


@cli.command("create-admin")
def create_admin(email: str, name: str = typer.Option("QHS Admin"), phone: str = typer.Option("+1 555 000 0000")):
    asyncio.run(_admin_link(email, True, name, phone))


@cli.command("admin-link")
def admin_link(email: str):
    asyncio.run(_admin_link(email, False, "", ""))


@cli.command("list-users")
def list_users():
    async def _run():
        async with SessionLocal() as db:
            for u in (await db.scalars(select(User).order_by(User.created_at))).all():
                typer.echo(f"{u.email:40} {u.role.value:8} active={u.is_active} created={u.created_at:%Y-%m-%d %H:%M}")
        await engine.dispose()

    asyncio.run(_run())


if __name__ == "__main__":
    cli()
