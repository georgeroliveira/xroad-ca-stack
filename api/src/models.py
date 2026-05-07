"""SQLModel ORM models — backed tables for certificates and audit_log.

These also serve as the canonical schema definition used by tests
(`SQLModel.metadata.create_all`). Production schema comes from
`migrations/`.
"""
from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


class CertificateProfile(str, Enum):
    """Certificate signing profile — auth or sign."""

    auth = "auth"
    sign = "sign"


class CertificateStatus(str, Enum):
    """Lifecycle state of an issued certificate."""

    valid = "valid"
    revoked = "revoked"


def _utc_now() -> datetime:
    """Return the current UTC time as a timezone-naive datetime.

    Postgres stores TIMESTAMP without TZ in our schema, so we strip the
    tzinfo before persisting. Keeping all timestamps in UTC is a deliberate
    convention.
    """
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Certificate(SQLModel, table=True):
    """One row per issued certificate."""

    __tablename__ = "certificates"

    id: int | None = Field(default=None, primary_key=True)
    serial: str = Field(unique=True, index=True, max_length=255)
    profile: CertificateProfile
    status: CertificateStatus = Field(default=CertificateStatus.valid, index=True)
    subject_dn: str | None = None
    issued_at: datetime = Field(default_factory=_utc_now, index=True)
    revoked_at: datetime | None = None
    not_before: datetime | None = None
    not_after: datetime | None = None
    requester_ip: str | None = Field(default=None, max_length=45)


class AuditLog(SQLModel, table=True):
    """Append-only audit trail for sign/revoke and other privileged ops."""

    __tablename__ = "audit_log"

    id: int | None = Field(default=None, primary_key=True)
    timestamp: datetime = Field(default_factory=_utc_now, index=True)
    event_type: str = Field(index=True, max_length=50)
    serial: str | None = Field(default=None, index=True, max_length=255)
    details: dict[str, Any] | None = Field(default=None, sa_column=Column(JSON))
