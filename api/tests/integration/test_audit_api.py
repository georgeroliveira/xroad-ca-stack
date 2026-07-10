"""Integration tests for GET /api/v1/audit-log."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi.testclient import TestClient
from sqlmodel import Session

from src.models import AuditLog


def _seed_audit(session: Session) -> None:
    session.add(
        AuditLog(
            timestamp=datetime(2026, 5, 6, 12, 14, tzinfo=timezone.utc).replace(tzinfo=None),
            event_type="cert_signed",
            serial="0x1A2B3C",
            details={"profile": "auth", "client_ip": "10.0.0.5"},
        )
    )
    session.add(
        AuditLog(
            timestamp=datetime(2026, 5, 5, 22, 3, tzinfo=timezone.utc).replace(tzinfo=None),
            event_type="cert_revoked",
            serial="0x1A2B3C",
            details={"client_ip": "10.0.0.12"},
        )
    )
    session.commit()


def test_audit_log_requires_auth(unauthed_client: TestClient) -> None:
    res = unauthed_client.get("/api/v1/audit-log")
    assert res.status_code == 401


def test_audit_log_empty(client: TestClient) -> None:
    res = client.get("/api/v1/audit-log")
    assert res.status_code == 200
    body = res.json()
    assert body == {"entries": [], "count": 0}


def test_audit_log_lists_events(
    client: TestClient,
    session: Session,
) -> None:
    _seed_audit(session)
    res = client.get("/api/v1/audit-log")
    assert res.status_code == 200
    body = res.json()
    assert body["count"] == 2
    assert body["entries"][0]["event_type"] == "cert_signed"
    assert body["entries"][0]["actor"] == "10.0.0.5"
    assert body["entries"][1]["event_type"] == "cert_revoked"


def test_audit_log_filter_by_serial(
    client: TestClient,
    session: Session,
) -> None:
    _seed_audit(session)
    session.add(
        AuditLog(
            event_type="cert_signed",
            serial="0xOTHER",
            details={"profile": "sign", "client_ip": "10.0.0.9"},
        )
    )
    session.commit()

    res = client.get("/api/v1/audit-log", params={"serial": "0x1A2B3C"})
    assert res.status_code == 200
    assert res.json()["count"] == 2


def test_audit_log_created_on_sign(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    sign_res = client.post(
        "/api/v1/sign",
        data={"profile": "auth"},
        files={"csr": ("csr.pem", valid_csr_pem, "application/x-pem-file")},
    )
    assert sign_res.status_code == 200
    serial = sign_res.json()["serial"]

    audit_res = client.get("/api/v1/audit-log", params={"serial": serial})
    assert audit_res.status_code == 200
    entries = audit_res.json()["entries"]
    assert len(entries) == 1
    assert entries[0]["event_type"] == "cert_signed"
    assert entries[0]["details"]["profile"] == "auth"
