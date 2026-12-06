"""Append-only audit trail. Rows are staged on the caller's session and committed with the change."""
from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from models import AuditLog, User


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
    event_type: str,
    description: str,
    actor: User | None,
    target: User | None = None,
    target_email: str | None = None,
    previous_status: str | None = None,
    new_status: str | None = None,
    reason: str | None = None,
    request: Request | None = None,
) -> None:
    db.add(
        AuditLog(
            user_id=actor.id if actor else None,
            actor_email=actor.email if actor else None,
            actor_role=actor.role.value if actor else None,
            event_type=event_type,
            event_description=description,
            target_user_id=target.id if target else None,
            target_email=target.email if target else target_email,
            previous_status=previous_status,
            new_status=new_status,
            reason=reason,
            ip_address=client_ip(request),
        )
    )
