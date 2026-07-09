"""Integration tests for the setup wizard API."""
from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from src.ca_init import CaIdentity
from src.config import Settings


@pytest.fixture
def setup_client(client: TestClient, test_settings: Settings) -> TestClient:
    """Client for setup tests — CA dir starts uninitialized."""
    return client


def test_setup_status_uninitialized(setup_client: TestClient) -> None:
    res = setup_client.get("/api/v1/setup/status")
    assert res.status_code == 200
    body = res.json()
    assert body["initialized"] is False
    assert body["identity"] is None


def test_setup_initialize_success(
    setup_client: TestClient,
    test_settings: Settings,
) -> None:
    ca_dir = Path(test_settings.ca_dir)
    stamped = CaIdentity(
        organization="Novo Cliente",
        ca_common_name="Novo Cliente CA Root",
        ocsp_common_name="Novo Cliente OCSP",
        tsa_common_name="Novo Cliente TSA",
    )

    with patch("src.routes.setup.initialize_ca", return_value=stamped) as init_mock:
        res = setup_client.post(
            "/api/v1/setup/initialize",
            json={"organization": "Novo Cliente"},
        )

    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "initialized"
    assert body["identity"]["organization"] == "Novo Cliente"
    assert body["identity"]["ca_common_name"] == "Novo Cliente CA Root"
    init_mock.assert_called_once()


def test_setup_initialize_rejects_invalid_chars(setup_client: TestClient) -> None:
    res = setup_client.post(
        "/api/v1/setup/initialize",
        json={"organization": "Cliente<script>"},
    )
    assert res.status_code == 422


def test_setup_initialize_conflict_when_initialized(
    setup_client: TestClient,
    test_settings: Settings,
) -> None:
    ca_dir = Path(test_settings.ca_dir)
    (ca_dir / "certs").mkdir(exist_ok=True)
    (ca_dir / "certs" / "ca.cert.pem").write_text("pem", encoding="utf-8")

    res = setup_client.post(
        "/api/v1/setup/initialize",
        json={"organization": "Outro Cliente"},
    )
    assert res.status_code == 409


def test_setup_does_not_require_api_key(unauthed_client: TestClient) -> None:
    res = unauthed_client.get("/api/v1/setup/status")
    assert res.status_code == 200
