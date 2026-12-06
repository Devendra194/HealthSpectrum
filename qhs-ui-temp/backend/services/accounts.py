"""Audit trail + account helpers shared by auth, admin and CLI code paths."""
import logging
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import Request
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from core.config import settings
from core.security import new_reset_token
from models.user import AuditLog, PasswordResetToken, User
from services.email import password_reset_email, send_email

logger = logging.getLogger(__name__)


def client_ip(request: Request | None) -> str | None:
    if request is None:
        return None
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        return fwd.split(",")[0].strip()[:45]
    return request.client.host[:45] if request.client else None


def record_audit(
    db: AsyncSession,
    *,
    action: str,
    actor: User | None,
    target: User | None = None,
    target_email: str | None = None,
    details: dict | None = None,
    request: Request | None = None,
) -> None:
    """Stage an audit row on the caller's session (committed together with the change it records)."""
    db.add(
        AuditLog(
            id=uuid.uuid4(),
            created_at=datetime.now(timezone.utc),
            actor_id=actor.id if actor else None,
            actor_email=actor.email if actor else None,
            actor_role=actor.role.value if actor else None,
            action=action,
            target_user_id=target.id if target else None,
            target_email=(target.email if target else target_email),
            details=details or {},
            ip_address=client_ip(request),
        )
    )


async def revoke_password_links(db: AsyncSession, user_id: uuid.UUID) -> None:
    """Invalidate every unused set/reset-password link for a user (email change, password change, deactivation)."""
    await db.execute(
        update(PasswordResetToken)
        .where(PasswordResetToken.user_id == user_id, PasswordResetToken.used_at.is_(None))
        .values(used_at=datetime.now(timezone.utc))
    )


async def issue_password_link(db: AsyncSession, user: User, minutes: int) -> str:
    """Create a single-use set/reset-password token (hash stored) and return the link. Caller commits."""
    now = datetime.now(timezone.utc)
    await db.execute(
        update(PasswordResetToken)
        .where(PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None))
        .values(used_at=now)
    )
    raw, token_hash = new_reset_token()
    db.add(PasswordResetToken(user_id=user.id, token_hash=token_hash, expires_at=now + timedelta(minutes=minutes)))
    url = f"{settings.APP_URL}/reset-password?token={raw}"
    if settings.is_development:
        logger.warning("[DEV ONLY] Password link for %s: %s", user.email, url)
    return url


async def deliver_password_email(email: str, full_name: str, url: str, minutes: int) -> None:
    subject, html = password_reset_email(full_name, url, minutes)
    email_id = await send_email(to=email, subject=subject, html=html)
    logger.info("Password email %s", "sent" if email_id else "NOT sent")
