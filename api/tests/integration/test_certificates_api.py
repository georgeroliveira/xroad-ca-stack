"""HTTP-level tests for the /api/v1/certificates endpoints."""
from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

from src.models import Certificate, CertificateProfile, CertificateStatus
from sqlmodel import Session


# --------------------------------------------------------------------------- #
#  Auth                                                                       #
# --------------------------------------------------------------------------- #

def test_protected_endpoint_requires_key(unauthed_client: TestClient) -> None:
    res = unauthed_client.get("/api/v1/stats")
    assert res.status_code == 401


def test_protected_endpoint_rejects_wrong_key(unauthed_client: TestClient) -> None:
    res = unauthed_client.get(
        "/api/v1/stats", headers={"X-API-Key": "wrong-key-1234567890"},
    )
    assert res.status_code == 401


# --------------------------------------------------------------------------- #
#  /api/v1/stats                                                              #
# --------------------------------------------------------------------------- #

def test_stats_empty(client: TestClient) -> None:
    res = client.get("/api/v1/stats")
    assert res.status_code == 200
    body = res.json()
    assert body == {
        "total_certificates": 0,
        "valid_certificates": 0,
        "revoked_certificates": 0,
        "held_certificates": 0,
        "auth_certificates": 0,
        "sign_certificates": 0,
    }


def test_stats_counts_by_status_and_profile(
    client: TestClient, session: Session,
) -> None:
    session.add_all([
        Certificate(serial="A1", profile=CertificateProfile.auth, status=CertificateStatus.valid),
        Certificate(serial="A2", profile=CertificateProfile.auth, status=CertificateStatus.revoked),
        Certificate(serial="S1", profile=CertificateProfile.sign, status=CertificateStatus.valid),
    ])
    session.commit()

    res = client.get("/api/v1/stats")
    body = res.json()
    assert body["total_certificates"] == 3
    assert body["valid_certificates"] == 2
    assert body["revoked_certificates"] == 1
    assert body["auth_certificates"] == 2
    assert body["sign_certificates"] == 1


# --------------------------------------------------------------------------- #
#  /api/v1/certificates                                                       #
# --------------------------------------------------------------------------- #

def test_list_filters_by_status(client: TestClient, session: Session) -> None:
    session.add_all([
        Certificate(serial="V1", profile=CertificateProfile.auth, status=CertificateStatus.valid),
        Certificate(serial="R1", profile=CertificateProfile.auth, status=CertificateStatus.revoked),
    ])
    session.commit()

    res = client.get("/api/v1/certificates?status=valid")
    assert res.status_code == 200
    body = res.json()
    assert body["count"] == 1
    assert body["certificates"][0]["serial"] == "V1"


def test_list_filters_by_profile(client: TestClient, session: Session) -> None:
    session.add_all([
        Certificate(serial="A", profile=CertificateProfile.auth),
        Certificate(serial="S", profile=CertificateProfile.sign),
    ])
    session.commit()

    res = client.get("/api/v1/certificates?profile=sign")
    assert res.status_code == 200
    assert {c["serial"] for c in res.json()["certificates"]} == {"S"}


def test_get_certificate_returns_404_for_missing(client: TestClient) -> None:
    res = client.get("/api/v1/certificate/DOES-NOT-EXIST")
    assert res.status_code == 404


# --------------------------------------------------------------------------- #
#  /api/v1/sign                                                               #
# --------------------------------------------------------------------------- #

def test_sign_rejects_oversized_csr(
    client: TestClient, valid_csr_pem: bytes, mock_sign_subprocess: Any,
) -> None:
    huge = b"x" * 60_000  # > 50KB
    res = client.post(
        "/api/v1/sign",
        data={"profile": "auth"},
        files={"csr": ("big.csr", huge, "application/x-pem-file")},
    )
    assert res.status_code == 413


def test_sign_rejects_unsupported_mime(
    client: TestClient, valid_csr_pem: bytes,
) -> None:
    res = client.post(
        "/api/v1/sign",
        data={"profile": "auth"},
        files={"csr": ("csr.bin", valid_csr_pem, "image/png")},
    )
    assert res.status_code == 415


def test_sign_rejects_invalid_csr(
    client: TestClient, make_csr: Any,
) -> None:
    bad = make_csr(country=None)
    res = client.post(
        "/api/v1/sign",
        data={"profile": "auth"},
        files={"csr": ("bad.csr", bad, "application/x-pem-file")},
    )
    assert res.status_code == 400
    assert "Missing required DN attribute: C" in res.json()["error"]


def test_sign_happy_path(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    res = client.post(
        "/api/v1/sign",
        data={"profile": "auth"},
        files={"csr": ("csr.pem", valid_csr_pem, "application/x-pem-file")},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["serial"] == "1A2B3C"  # from the fixture cert
    assert body["profile"] == "auth"
    assert body["status"] == "valid"
    assert body["certificate"].startswith("-----BEGIN CERTIFICATE-----")
