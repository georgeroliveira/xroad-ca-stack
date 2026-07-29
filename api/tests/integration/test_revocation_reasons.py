"""Revocation reason codes and the certificateHold / unhold lifecycle.

The revoke.py subprocess is mocked — what these exercise is the API
contract and the DB state machine: which reason reaches the script,
which status a certificate lands in, and which transitions are refused.
``tests/unit/test_revoke_script.py`` covers the argv on the other side of
that mock, and the Docker gate covers the real openssl.

The revoke mock is a context manager rather than a fixture on purpose:
it patches the same ``src.ca_operations.subprocess.run`` that
``mock_sign_subprocess`` does, so it has to stay scoped to the revoke
call or it would swallow the canned certificate the signing step needs.
"""
from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

# Every reason the API accepts, minus certificateHold, which suspends
# rather than revokes and is exercised separately below.
PERMANENT_REASONS = [
    "unspecified",
    "keyCompromise",
    "cACompromise",
    "affiliationChanged",
    "superseded",
    "cessationOfOperation",
]


@contextmanager
def revoke_mock() -> Iterator[MagicMock]:
    """Stand in for the revoke.py subprocess, capturing its argv."""
    fake = MagicMock(returncode=0, stdout=b"", stderr=b"")
    with patch("src.ca_operations.subprocess.run", return_value=fake) as run, \
         patch("src.ca_operations.Path.is_file", return_value=True):
        yield run


def _sign(client: TestClient, csr: bytes) -> str:
    res = client.post(
        "/api/v1/sign",
        data={"profile": "auth"},
        files={"csr": ("csr.pem", csr, "application/x-pem-file")},
    )
    assert res.status_code == 200, res.text
    return str(res.json()["serial"])


def _script_argv(run: MagicMock) -> list[str]:
    return list(run.call_args.args[0])


# --------------------------------------------------------------------------- #
#  Reason codes                                                               #
# --------------------------------------------------------------------------- #

@pytest.mark.parametrize("reason", PERMANENT_REASONS)
def test_each_reason_is_recorded_and_forwarded(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
    reason: str,
) -> None:
    serial = _sign(client, valid_csr_pem)

    with revoke_mock() as run:
        res = client.post(f"/api/v1/revoke/{serial}", json={"reason": reason})

    assert res.status_code == 200, res.text
    assert res.json() == {"status": "revoked", "serial": serial, "reason": reason}
    argv = _script_argv(run)
    assert argv[argv.index("--reason") + 1] == reason

    detail = client.get(f"/api/v1/certificate/{serial}").json()
    assert detail["status"] == "revoked"
    assert detail["reason"] == reason


def test_reason_may_arrive_as_a_query_parameter(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    """The smoke test and curl users have no convenient JSON body."""
    serial = _sign(client, valid_csr_pem)

    with revoke_mock():
        res = client.post(f"/api/v1/revoke/{serial}?reason=superseded")

    assert res.status_code == 200, res.text
    assert res.json()["reason"] == "superseded"


def test_conflicting_reasons_are_rejected(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    """Silently preferring one channel over the other would hide a mistake."""
    serial = _sign(client, valid_csr_pem)

    with revoke_mock() as run:
        res = client.post(
            f"/api/v1/revoke/{serial}?reason=superseded",
            json={"reason": "keyCompromise"},
        )

    assert res.status_code == 400
    run.assert_not_called()
    assert client.get(f"/api/v1/certificate/{serial}").json()["status"] == "valid"


def test_matching_reasons_in_both_channels_are_accepted(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    serial = _sign(client, valid_csr_pem)

    with revoke_mock():
        res = client.post(
            f"/api/v1/revoke/{serial}?reason=superseded",
            json={"reason": "superseded"},
        )

    assert res.status_code == 200, res.text


def test_unknown_reason_is_rejected(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    serial = _sign(client, valid_csr_pem)

    with revoke_mock() as run:
        res = client.post(
            f"/api/v1/revoke/{serial}", json={"reason": "notARealReason"}
        )

    assert res.status_code == 422
    run.assert_not_called()


def test_omitted_reason_defaults_to_unspecified(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    """Pre-reason callers must keep working unchanged."""
    serial = _sign(client, valid_csr_pem)

    with revoke_mock():
        res = client.post(f"/api/v1/revoke/{serial}")

    assert res.status_code == 200, res.text
    assert res.json()["reason"] == "unspecified"


# --------------------------------------------------------------------------- #
#  Hold / unhold                                                              #
# --------------------------------------------------------------------------- #

def test_hold_suspends_without_revoking(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    serial = _sign(client, valid_csr_pem)

    with revoke_mock():
        res = client.post(
            f"/api/v1/revoke/{serial}", json={"reason": "certificateHold"}
        )

    assert res.status_code == 200, res.text
    assert res.json() == {
        "status": "hold",
        "serial": serial,
        "reason": "certificateHold",
    }

    stats = client.get("/api/v1/stats").json()
    assert stats["held_certificates"] == 1
    assert stats["revoked_certificates"] == 0
    assert stats["valid_certificates"] == 0
    # valid + revoked + held still accounts for every row.
    assert stats["total_certificates"] == 1


def test_hold_then_unhold_returns_the_certificate_to_valid(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    serial = _sign(client, valid_csr_pem)
    with revoke_mock():
        client.post(f"/api/v1/revoke/{serial}", json={"reason": "certificateHold"})

    with revoke_mock() as run:
        res = client.post(f"/api/v1/unhold/{serial}")

    assert res.status_code == 200, res.text
    assert res.json() == {"status": "valid", "serial": serial, "reason": None}
    assert "--unhold" in _script_argv(run)

    detail = client.get(f"/api/v1/certificate/{serial}").json()
    assert detail["status"] == "valid"
    assert detail["reason"] is None
    assert detail["revoked_at"] is None


def test_held_certificate_can_be_escalated_to_a_permanent_reason(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    """A suspension later confirmed as a compromise must not be a dead end."""
    serial = _sign(client, valid_csr_pem)
    with revoke_mock():
        client.post(f"/api/v1/revoke/{serial}", json={"reason": "certificateHold"})

    with revoke_mock():
        res = client.post(f"/api/v1/revoke/{serial}", json={"reason": "keyCompromise"})

    assert res.status_code == 200, res.text
    assert res.json()["status"] == "revoked"
    assert res.json()["reason"] == "keyCompromise"
    assert client.get("/api/v1/stats").json()["held_certificates"] == 0


def test_holding_a_held_certificate_is_idempotent(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    serial = _sign(client, valid_csr_pem)
    with revoke_mock():
        client.post(f"/api/v1/revoke/{serial}", json={"reason": "certificateHold"})

    with revoke_mock() as run:
        res = client.post(
            f"/api/v1/revoke/{serial}", json={"reason": "certificateHold"}
        )

    assert res.status_code == 200
    assert res.json()["status"] == "hold"
    run.assert_not_called()


def test_unhold_on_a_valid_certificate_is_idempotent(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    serial = _sign(client, valid_csr_pem)

    with revoke_mock() as run:
        res = client.post(f"/api/v1/unhold/{serial}")

    assert res.status_code == 200
    assert res.json()["status"] == "valid"
    run.assert_not_called()


def test_unhold_refuses_a_permanently_revoked_certificate(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    """Only certificateHold is reversible; anything else must stay revoked."""
    serial = _sign(client, valid_csr_pem)
    with revoke_mock():
        client.post(f"/api/v1/revoke/{serial}", json={"reason": "keyCompromise"})

    with revoke_mock() as run:
        res = client.post(f"/api/v1/unhold/{serial}")

    assert res.status_code == 409
    run.assert_not_called()
    assert client.get(f"/api/v1/certificate/{serial}").json()["status"] == "revoked"


def test_unhold_unknown_serial_returns_404(client: TestClient) -> None:
    res = client.post("/api/v1/unhold/DEADBEEF")

    assert res.status_code == 404


def test_unhold_requires_authentication(unauthed_client: TestClient) -> None:
    res = unauthed_client.post("/api/v1/unhold/0E")

    assert res.status_code == 401


# --------------------------------------------------------------------------- #
#  Audit trail                                                                #
# --------------------------------------------------------------------------- #

def test_hold_and_unhold_are_audited_with_the_reason(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    serial = _sign(client, valid_csr_pem)
    with revoke_mock():
        client.post(f"/api/v1/revoke/{serial}", json={"reason": "certificateHold"})
        client.post(f"/api/v1/unhold/{serial}")

    entries = client.get(f"/api/v1/audit-log?serial={serial}").json()["entries"]
    events = {entry["event_type"] for entry in entries}

    assert {"cert_signed", "cert_held", "cert_unheld"} <= events
    held = next(e for e in entries if e["event_type"] == "cert_held")
    assert held["details"]["reason"] == "certificateHold"


def test_revocation_reason_reaches_the_audit_log(
    client: TestClient,
    valid_csr_pem: bytes,
    mock_sign_subprocess: Any,
) -> None:
    serial = _sign(client, valid_csr_pem)
    with revoke_mock():
        client.post(f"/api/v1/revoke/{serial}", json={"reason": "keyCompromise"})

    entries = client.get(f"/api/v1/audit-log?serial={serial}").json()["entries"]
    revoked = next(e for e in entries if e["event_type"] == "cert_revoked")

    assert revoked["details"]["reason"] == "keyCompromise"
