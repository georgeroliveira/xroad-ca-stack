"""Pydantic API schemas.

Kept distinct from the SQLModel table classes so we can evolve the
public contract independently of the storage shape.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from .models import CertificateProfile, CertificateStatus, RevocationReason


class CertificateResponse(BaseModel):
    """A single certificate in the public API.

    The frontend depends on this exact field set — keep it stable.
    The wire field name ``subject`` is the alias for the storage column
    ``subject_dn``; ``populate_by_name=True`` lets us build the model from
    SQLModel rows (which use the storage name) and still serialize the
    public name.
    """

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    serial: str
    profile: CertificateProfile
    status: CertificateStatus
    subject: str | None = Field(default=None, alias="subject_dn")
    certificate: str | None = None
    issued_at: datetime | None = None
    revoked_at: datetime | None = None
    reason: RevocationReason | None = None
    not_before: datetime | None = None
    not_after: datetime | None = None


class CertificatesListResponse(BaseModel):
    """Paginated list of certificates."""

    certificates: list[CertificateResponse]
    count: int


class StatsResponse(BaseModel):
    """High-level CA counters used by the dashboard.

    ``held_certificates`` is counted separately from ``revoked``, so
    ``valid + revoked + held`` accounts for every row in ``total``.
    """

    total_certificates: int
    valid_certificates: int
    revoked_certificates: int
    held_certificates: int = 0
    auth_certificates: int
    sign_certificates: int


class RevokeRequest(BaseModel):
    """Optional body of POST /api/v1/revoke/{serial}.

    ``None`` — an omitted body, or an omitted field — means RFC 5280
    ``unspecified``, which the CA records by leaving the reasonCode
    extension out entirely, as 5.3.1 recommends. It stays distinct from
    an explicit ``"unspecified"`` only so the route can tell a caller
    that passed nothing from one that disagrees with the query string.
    """

    reason: RevocationReason | None = None


class RevokeResponse(BaseModel):
    """Result of a successful revocation, hold, or unhold."""

    status: CertificateStatus
    serial: str
    reason: RevocationReason | None = None


class HealthResponse(BaseModel):
    """Result of the deep health check."""

    status: str  # healthy | degraded | unhealthy
    timestamp: datetime
    checks: dict[str, str]


class ErrorResponse(BaseModel):
    """Generic error envelope used by exception handlers."""

    error: str
    details: str | None = None


class AuditLogEntryResponse(BaseModel):
    """One row from the audit_log table."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    timestamp: datetime
    event_type: str
    serial: str | None = None
    actor: str | None = None
    details: dict[str, Any] | None = None


class AuditLogListResponse(BaseModel):
    """Paginated audit trail."""

    entries: list[AuditLogEntryResponse]
    count: int
