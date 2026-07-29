"""End-to-end lifecycle test: sign → list (valid) → revoke → list (revoked).

Subprocess calls are mocked but the rest of the path (validation, DB,
serialization, response shape) is exercised for real.
"""
from __future__ import annotations

from typing import Any
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient


def test_full_lifecycle(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    # 1. Sign.
    sign_res = client.post(
        "/api/v1/sign",
        data={"profile": "auth"},
        files={"csr": ("csr.pem", valid_csr_pem, "application/x-pem-file")},
    )
    assert sign_res.status_code == 200, sign_res.text
    serial = sign_res.json()["serial"]

    # 2. Stats reflect 1 valid auth cert.
    stats = client.get("/api/v1/stats").json()
    assert stats == {
        "total_certificates": 1,
        "valid_certificates": 1,
        "revoked_certificates": 0,
        "held_certificates": 0,
        "auth_certificates": 1,
        "sign_certificates": 0,
    }

    # 3. Listed under valid filter.
    listing = client.get("/api/v1/certificates?status=valid").json()
    assert listing["count"] == 1
    assert listing["certificates"][0]["serial"] == serial

    # 4. Revoke. Patch revoke subprocess only.
    fake = MagicMock(returncode=0, stdout=b"", stderr=b"")
    with patch("src.ca_operations.subprocess.run", return_value=fake), \
         patch("src.ca_operations.Path.is_file", return_value=True):
        rev_res = client.post(f"/api/v1/revoke/{serial}")
    assert rev_res.status_code == 200
    assert rev_res.json() == {
        "status": "revoked",
        "serial": serial,
        "reason": "unspecified",
    }

    # 5. Stats now show 1 revoked.
    stats2 = client.get("/api/v1/stats").json()
    assert stats2["valid_certificates"] == 0
    assert stats2["revoked_certificates"] == 1

    # 6. Listing under revoked.
    listing2 = client.get("/api/v1/certificates?status=revoked").json()
    assert listing2["count"] == 1
    assert listing2["certificates"][0]["status"] == "revoked"


def test_revoke_unknown_serial_returns_404(client: TestClient) -> None:
    res = client.post("/api/v1/revoke/DEADBEEF")
    assert res.status_code == 404


def test_revoke_already_revoked_is_idempotent(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    sign_res = client.post(
        "/api/v1/sign",
        data={"profile": "auth"},
        files={"csr": ("csr.pem", valid_csr_pem, "application/x-pem-file")},
    )
    serial = sign_res.json()["serial"]

    fake = MagicMock(returncode=0, stdout=b"", stderr=b"")
    with patch("src.ca_operations.subprocess.run", return_value=fake), \
         patch("src.ca_operations.Path.is_file", return_value=True):
        first = client.post(f"/api/v1/revoke/{serial}")
        second = client.post(f"/api/v1/revoke/{serial}")

    assert first.status_code == 200
    assert second.status_code == 200
    assert second.json() == {
        "status": "revoked",
        "serial": serial,
        "reason": "unspecified",
    }
