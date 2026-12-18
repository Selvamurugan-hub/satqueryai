import uuid
from typing import Optional

from fastapi import Request
from sqlalchemy.orm import Session

from backend.app.models.analysis import AuditLog, User


def write_audit_log(
    db: Session,
    request: Optional[Request],
    action: str,
    resource: str,
    details: str = "",
    user: Optional[User] = None,
    username: Optional[str] = None,
) -> None:
    """Persist an audit log entry without storing secrets or sensitive payloads."""
    client_ip = None
    if request and request.client:
        client_ip = request.client.host

    entry = AuditLog(
        id=str(uuid.uuid4()),
        user_id=user.id if user else None,
        username=user.username if user else username,
        action=action[:64],
        resource=resource[:128],
        details=(details or "")[:255],
        ip=client_ip,
    )
    db.add(entry)
    db.commit()
