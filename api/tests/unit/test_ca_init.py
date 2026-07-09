"""Unit tests for CA bootstrap helpers."""
from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import patch

import pytest

from src.ca_init import (
    CaIdentity,
    initialize_ca,
    is_ca_initialized,
    read_identity,
)
from src.config import Settings
from src.exceptions import CAOperationError


@pytest.fixture
def ca_layout(tmp_path: Path) -> Path:
    """Minimal CA directory tree for init tests."""
    root = tmp_path / "ca"
    for sub in ("private", "certs", "newcerts", "crl", "csr"):
        (root / sub).mkdir(parents=True)
    (root / "CA.cnf").write_text("# test\n", encoding="utf-8")
    (root / "init.sh").write_text("#!/bin/bash\necho ok\n", encoding="utf-8")
    return root


@pytest.fixture
def init_settings(ca_layout: Path) -> Settings:
    return Settings(
        api_key="test-api-key-1234567890",
        db_password="test-db-password",
        ca_dir=str(ca_layout),
        sign_script="/nonexistent/sign.py",
        revoke_script="/nonexistent/revoke.py",
        environment="test",
        subprocess_timeout_seconds=5,
    )


def test_is_ca_initialized_false_when_no_cert(ca_layout: Path, init_settings: Settings) -> None:
    assert is_ca_initialized(init_settings) is False


def test_is_ca_initialized_true_when_cert_exists(ca_layout: Path, init_settings: Settings) -> None:
    (ca_layout / "certs" / "ca.cert.pem").write_text("pem", encoding="utf-8")
    assert is_ca_initialized(init_settings) is True


def test_read_identity_roundtrip(ca_layout: Path, init_settings: Settings) -> None:
    payload = {
        "organization": "Cliente ABC",
        "ca_common_name": "Cliente ABC CA Root",
        "ocsp_common_name": "Cliente ABC OCSP",
        "tsa_common_name": "Cliente ABC TSA",
        "initialized_at": "2026-05-06T12:00:00",
    }
    (ca_layout / "ca-identity.json").write_text(json.dumps(payload), encoding="utf-8")
    identity = read_identity(init_settings)
    assert identity is not None
    assert identity.organization == "Cliente ABC"
    assert identity.ca_common_name == "Cliente ABC CA Root"


def test_initialize_ca_runs_script_and_persists_identity(
    ca_layout: Path,
    init_settings: Settings,
) -> None:
    identity = CaIdentity(
        organization="Prefeitura Teste",
        ca_common_name="Prefeitura Teste CA Root",
        ocsp_common_name="Prefeitura Teste OCSP",
        tsa_common_name="Prefeitura Teste TSA",
    )

    with patch("src.ca_init.subprocess.run") as run:
        run.return_value.returncode = 0
        run.return_value.stdout = b""
        run.return_value.stderr = b""
        result = initialize_ca(identity, settings=init_settings)

    assert result.organization == "Prefeitura Teste"
    assert (ca_layout / "ca-identity.json").is_file()
    assert (ca_layout / ".initialized").is_file()
    saved = json.loads((ca_layout / "ca-identity.json").read_text(encoding="utf-8"))
    assert saved["organization"] == "Prefeitura Teste"
    env = run.call_args.kwargs["env"]
    assert env["DN_CA_O"] == "Prefeitura Teste"


def test_initialize_ca_rejects_when_already_initialized(
    ca_layout: Path,
    init_settings: Settings,
) -> None:
    (ca_layout / "certs" / "ca.cert.pem").write_text("pem", encoding="utf-8")
    identity = CaIdentity(
        organization="X",
        ca_common_name="X CA Root",
        ocsp_common_name="X OCSP",
        tsa_common_name="X TSA",
    )
    with pytest.raises(CAOperationError) as exc:
        initialize_ca(identity, settings=init_settings)
    assert exc.value.status_code == 409
