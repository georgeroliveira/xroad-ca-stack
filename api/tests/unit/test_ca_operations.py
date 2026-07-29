"""Unit tests for ``src.ca_operations`` — subprocess wrapping."""
from __future__ import annotations

import subprocess
from unittest.mock import MagicMock, patch

import pytest

from src.ca_operations import (
    parse_certificate, revoke_serial, serial_to_hex, sign_csr, to_naive_utc,
)
from src.config import Settings
from src.exceptions import CAOperationError


def _settings(tmp_path) -> Settings:
    sign_path = tmp_path / "sign.py"
    sign_path.write_text("# fake")
    revoke_path = tmp_path / "revoke.py"
    revoke_path.write_text("# fake")
    return Settings(
        api_key="x" * 16,
        db_password="x" * 16,
        sign_script=str(sign_path),
        revoke_script=str(revoke_path),
        subprocess_timeout_seconds=5,
    )


# --------------------------------------------------------------------------- #
#  sign_csr                                                                   #
# --------------------------------------------------------------------------- #

def test_sign_csr_returns_pem_on_success(tmp_path) -> None:
    cfg = _settings(tmp_path)
    fake = MagicMock(returncode=0, stdout=b"-----BEGIN CERTIFICATE-----\n", stderr=b"")
    with patch("src.ca_operations.subprocess.run", return_value=fake):
        out = sign_csr(b"csr", "auth", settings=cfg)
    assert out.startswith("-----BEGIN CERTIFICATE-----")


def test_sign_csr_raises_when_subprocess_fails(tmp_path) -> None:
    cfg = _settings(tmp_path)
    fake = MagicMock(returncode=1, stdout=b"", stderr=b"openssl: bad CSR")
    with patch("src.ca_operations.subprocess.run", return_value=fake):
        with pytest.raises(CAOperationError) as exc:
            sign_csr(b"csr", "auth", settings=cfg)
    assert exc.value.public_message == "Certificate signing failed"
    assert exc.value.detail is not None and "openssl" in exc.value.detail


def test_sign_csr_raises_on_timeout(tmp_path) -> None:
    cfg = _settings(tmp_path)
    with patch(
        "src.ca_operations.subprocess.run",
        side_effect=subprocess.TimeoutExpired(cmd="x", timeout=1),
    ):
        with pytest.raises(CAOperationError) as exc:
            sign_csr(b"csr", "auth", settings=cfg)
    assert exc.value.status_code == 504


def test_sign_csr_raises_when_script_missing(tmp_path) -> None:
    cfg = Settings(
        api_key="x" * 16,
        db_password="x" * 16,
        sign_script="/totally/missing/sign.py",
    )
    with pytest.raises(CAOperationError) as exc:
        sign_csr(b"csr", "auth", settings=cfg)
    assert exc.value.status_code == 503


# --------------------------------------------------------------------------- #
#  revoke_serial                                                              #
# --------------------------------------------------------------------------- #

def test_revoke_serial_success(tmp_path) -> None:
    cfg = _settings(tmp_path)
    fake = MagicMock(returncode=0, stdout=b"", stderr=b"Data Base Updated")
    with patch("src.ca_operations.subprocess.run", return_value=fake):
        revoke_serial("0xABCD", settings=cfg)  # no raise


def test_revoke_serial_failure(tmp_path) -> None:
    cfg = _settings(tmp_path)
    fake = MagicMock(returncode=2, stdout=b"", stderr=b"Already revoked")
    with patch("src.ca_operations.subprocess.run", return_value=fake):
        with pytest.raises(CAOperationError):
            revoke_serial("0xABCD", settings=cfg)


# --------------------------------------------------------------------------- #
#  helpers                                                                    #
# --------------------------------------------------------------------------- #

def test_serial_to_hex_matches_openssl_format() -> None:
    # Even digit counts are already OpenSSL-shaped and stay untouched.
    assert serial_to_hex(0x1A2B3C) == "1A2B3C"
    assert serial_to_hex(255) == "FF"
    # Odd digit counts gain a leading zero so the value matches the
    # name OpenSSL gives the file in newcerts/.
    assert serial_to_hex(14) == "0E"
    assert serial_to_hex(9) == "09"
    assert serial_to_hex(0x100) == "0100"
    assert serial_to_hex(0) == "00"


def test_serial_to_hex_always_returns_even_length() -> None:
    for value in range(0, 4096):
        assert len(serial_to_hex(value)) % 2 == 0


def test_to_naive_utc_strips_timezone() -> None:
    from datetime import datetime, timezone
    aware = datetime(2026, 5, 6, 12, 0, tzinfo=timezone.utc)
    naive = to_naive_utc(aware)
    assert naive.tzinfo is None
    assert naive == datetime(2026, 5, 6, 12, 0)


def test_parse_certificate_invalid_pem_raises() -> None:
    with pytest.raises(CAOperationError):
        parse_certificate("not a certificate")
