"""GET /api/v1/audit-log — queryable audit trail from PostgreSQL."""
from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlmodel import Session, select

from ..auth import require_api_key
from ..db import get_session
from ..models import AuditLog
from ..schemas import AuditLogEntryResponse, AuditLogListResponse

router = APIRouter(
    prefix="/api/v1",
    tags=["audit"],
    dependencies=[Depends(require_api_key)],
)


def _actor_from_details(details: dict[str, Any] | None) -> str | None:
    if not details:
        return None
    client_ip = details.get("client_ip")
    return str(client_ip) if client_ip else None


@router.get("/audit-log", response_model=AuditLogListResponse)
def list_audit_log(
    session: Annotated[Session, Depends(get_session)],
    event_type: Annotated[
        str | None,
        Query(description="Filter by event type (e.g. cert_signed)."),
    ] = None,
    serial: Annotated[
        str | None,
        Query(description="Filter by certificate serial."),
    ] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> AuditLogListResponse:
    """Return audit events, newest first."""
    stmt = select(AuditLog)
    if event_type is not None:
        stmt = stmt.where(AuditLog.event_type == event_type)
    if serial is not None:
        stmt = stmt.where(AuditLog.serial == serial)
    stmt = stmt.order_by(AuditLog.timestamp.desc()).limit(limit)  # type: ignore[attr-defined]

    rows = session.exec(stmt).all()
    return AuditLogListResponse(
        entries=[
            AuditLogEntryResponse(
                id=row.id or 0,
                timestamp=row.timestamp,
                event_type=row.event_type,
                serial=row.serial,
                actor=_actor_from_details(row.details),
                details=row.details,
            )
            for row in rows
        ],
        count=len(rows),
    )
