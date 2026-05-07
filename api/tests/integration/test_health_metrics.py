"""Health endpoint and Prometheus metrics format checks."""
from __future__ import annotations

from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient


def test_health_no_auth_required(unauthed_client: TestClient) -> None:
    """/health is reachable without an API key (used by Docker HEALTHCHECK)."""
    fake_openssl = MagicMock(returncode=0, stdout=b"OpenSSL 3.x\n", stderr=b"")
    with patch("src.routes.health.subprocess.run", return_value=fake_openssl):
        res = unauthed_client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert set(body["checks"]) == {"database", "ca_filesystem", "openssl"}
    assert all(v == "ok" for v in body["checks"].values())


def test_health_returns_503_when_openssl_missing(unauthed_client: TestClient) -> None:
    """If openssl is unreachable the overall status is unhealthy → 503."""
    with patch(
        "src.routes.health.subprocess.run",
        side_effect=FileNotFoundError(),
    ):
        res = unauthed_client.get("/health")
    assert res.status_code == 503
    body = res.json()
    assert body["status"] == "unhealthy"
    assert body["checks"]["openssl"] == "fail"


def test_metrics_endpoint_format(unauthed_client: TestClient) -> None:
    """/metrics must return Prometheus text-format content-type."""
    res = unauthed_client.get("/metrics")
    assert res.status_code == 200
    assert "text/plain" in res.headers["content-type"]
    body = res.text
    # All declared metric names should appear (at least as # HELP lines).
    for name in (
        "ca_certificates_signed_total",
        "ca_certificates_revoked_total",
        "ca_sign_duration_seconds",
        "ca_api_requests_total",
        "ca_certificates_valid",
    ):
        assert name in body


def test_request_id_header_present(client: TestClient) -> None:
    """Every response should carry an X-Request-ID header."""
    res = client.get("/api/v1/stats")
    assert "x-request-id" in {k.lower() for k in res.headers.keys()}


def test_request_id_is_echoed_when_supplied(client: TestClient) -> None:
    """Client-supplied X-Request-ID is echoed back."""
    rid = "11111111-2222-3333-4444-555555555555"
    res = client.get("/api/v1/stats", headers={"X-Request-ID": rid})
    assert res.headers.get("x-request-id") == rid


def test_server_header_hidden(client: TestClient) -> None:
    """We strip the default Server: uvicorn banner."""
    res = client.get("/api/v1/stats")
    assert "server" not in {k.lower() for k in res.headers.keys()}
