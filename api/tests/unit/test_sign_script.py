"""Unit tests for the standalone CA signing script.

``sign.py`` is not part of the ``src`` package — it is a standalone script
baked into container images at ``/usr/local/bin/sign.py``. It exists twice
in the repo as byte-identical copies fed to two different images:

    api/scripts/sign.py  -> api/Dockerfile:70  -> ca-api image  (the signer)
    ca/scripts/sign.py   -> ca/Dockerfile:28   -> ca image

These tests load it by path and cover ``build_auth_san_override``, plus a
guard against the two copies drifting apart.
"""
from __future__ import annotations

import hashlib
import importlib.util
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

from src.ca_operations import serial_to_hex

API_SIGN = Path(__file__).parents[2] / "scripts" / "sign.py"
CA_SIGN = Path(__file__).parents[3] / "ca" / "scripts" / "sign.py"


def _load(path: Path, name: str) -> ModuleType:
    """Import a standalone script by file path."""
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture(scope="module")
def sign_module() -> ModuleType:
    """The copy that the ca-api container actually executes."""
    return _load(API_SIGN, "ca_sign_script")


# --------------------------------------------------------------------------- #
#  build_auth_san_override — SAN normalization                                #
# --------------------------------------------------------------------------- #

def test_dns_only_san_is_unchanged(sign_module: ModuleType) -> None:
    """"DNS:" is valid in both OpenSSL grammars — must pass through as-is."""
    result = sign_module.build_auth_san_override("DNS:cs.gdf.gov.br")

    assert "subjectAltName = DNS:cs.gdf.gov.br\n" in result
    assert "IP Address:" not in result


def test_ip_only_san_is_normalized(sign_module: ModuleType) -> None:
    """`openssl req -text` prints "IP Address:"; config syntax needs "IP:"."""
    result = sign_module.build_auth_san_override("IP Address:10.70.4.93")

    assert "subjectAltName = IP:10.70.4.93\n" in result
    assert "IP Address:" not in result


def test_mixed_san_normalizes_only_the_ip_part(sign_module: ModuleType) -> None:
    result = sign_module.build_auth_san_override(
        "DNS:cs.gdf.gov.br, IP Address:10.70.4.93"
    )

    assert "subjectAltName = DNS:cs.gdf.gov.br, IP:10.70.4.93\n" in result
    assert "IP Address:" not in result


def test_multiple_ip_sans_are_all_normalized(sign_module: ModuleType) -> None:
    """The GDF federation is addressed entirely by literal IP."""
    result = sign_module.build_auth_san_override(
        "IP Address:10.70.4.93, IP Address:10.70.4.21, IP Address:10.70.4.75"
    )

    assert (
        "subjectAltName = IP:10.70.4.93, IP:10.70.4.21, IP:10.70.4.75\n" in result
    )
    assert "IP Address:" not in result


def test_override_section_keeps_xroad_auth_profile(sign_module: ModuleType) -> None:
    """Normalization must not disturb the X-Road auth extension profile."""
    result = sign_module.build_auth_san_override("IP Address:10.70.4.93")

    assert result.startswith("[ extensions_auth ]\n")
    assert (
        "keyUsage = critical, digitalSignature, keyEncipherment, "
        "dataEncipherment, keyAgreement\n"
    ) in result
    assert "extendedKeyUsage = clientAuth, serverAuth\n" in result
    assert "basicConstraints = CA:FALSE\n" in result


# --------------------------------------------------------------------------- #
#  generate_serial / write_serial — random serials                            #
# --------------------------------------------------------------------------- #

def test_serial_is_even_length_uppercase_hex(sign_module: ModuleType) -> None:
    """OpenSSL's serial file only accepts an even number of hex digits."""
    serial = sign_module.generate_serial()

    assert len(serial) == 2 * sign_module.SERIAL_BYTES
    assert len(serial) % 2 == 0
    assert serial == serial.upper()
    int(serial, 16)  # raises if it isn't hex


def test_serial_carries_at_least_64_bits(sign_module: ModuleType) -> None:
    """The floor we promise; the default is 16 bytes, i.e. 127 usable bits."""
    assert sign_module.SERIAL_BYTES >= 8


def test_serial_top_bit_is_clear(sign_module: ModuleType) -> None:
    """Keeps the DER INTEGER positive without a 0x00 pad octet.

    A serial with the high bit set encodes as 17 octets instead of 16
    because DER has to prepend the pad; masking avoids that entirely.
    """
    for _ in range(200):
        serial = sign_module.generate_serial()
        value = int(serial, 16)

        assert value > 0
        assert value.bit_length() <= 8 * sign_module.SERIAL_BYTES - 1
        assert int(serial[:2], 16) < 0x80


def test_serial_survives_the_api_round_trip(sign_module: ModuleType) -> None:
    """The name OpenSSL writes must equal what the API derives back.

    sign.py names the file newcerts/<SERIAL>.pem from the string it
    generated; the API stores serial_to_hex(cert.serial_number), derived
    from the certificate's *integer* value. A leading zero octet would
    survive in the first and vanish in the second — serial_to_hex only
    restores a single nibble. That divergence is what broke revocation
    before migration 002, so pin the invariant here.
    """
    for _ in range(500):
        serial = sign_module.generate_serial()

        assert serial_to_hex(int(serial, 16)) == serial


def test_serials_do_not_repeat(sign_module: ModuleType) -> None:
    """Sequential serials are exactly what this replaces."""
    serials = {sign_module.generate_serial() for _ in range(500)}

    assert len(serials) == 500


def test_write_serial_round_trips(sign_module: ModuleType, tmp_path, monkeypatch) -> None:
    """openssl ca reads the serial file; it must hold exactly what we generated."""
    monkeypatch.setattr(sign_module, "CA_DIR", str(tmp_path))
    serial = sign_module.generate_serial()

    sign_module.write_serial(serial)

    written = (tmp_path / "serial").read_text()
    assert written == f"{serial}\n"
    assert written.strip() == serial


# --------------------------------------------------------------------------- #
#  validity_days — CERT_VALIDITY_DAYS                                         #
# --------------------------------------------------------------------------- #

def test_default_validity_is_three_years(
    sign_module: ModuleType, monkeypatch: Any,
) -> None:
    monkeypatch.delenv("CERT_VALIDITY_DAYS", raising=False)

    assert sign_module.validity_days() == 1095


def test_env_overrides_the_default(sign_module: ModuleType, monkeypatch: Any) -> None:
    monkeypatch.setenv("CERT_VALIDITY_DAYS", "365")

    assert sign_module.validity_days() == 365


def test_blank_env_falls_back_to_the_default(
    sign_module: ModuleType, monkeypatch: Any,
) -> None:
    """An unset variable in compose interpolates to an empty string."""
    monkeypatch.setenv("CERT_VALIDITY_DAYS", "   ")

    assert sign_module.validity_days() == 1095


@pytest.mark.parametrize("value", ["abc", "3.5", "0", "-1", "1095 days"])
def test_malformed_validity_is_fatal(
    sign_module: ModuleType, monkeypatch: Any, value: str,
) -> None:
    """Better to refuse to sign than to issue an unintended lifetime."""
    monkeypatch.setenv("CERT_VALIDITY_DAYS", value)

    with pytest.raises(SystemExit) as exc:
        sign_module.validity_days()

    assert exc.value.code == 1


# --------------------------------------------------------------------------- #
#  Duplicate-source guard                                                     #
# --------------------------------------------------------------------------- #

def test_both_sign_script_copies_are_identical() -> None:
    """api/scripts and ca/scripts feed different images and must not drift.

    Patching only one copy silently ships an unfixed script in the other
    image — the failure mode that produced this test file.
    """
    api_digest = hashlib.sha256(API_SIGN.read_bytes()).hexdigest()
    ca_digest = hashlib.sha256(CA_SIGN.read_bytes()).hexdigest()

    assert api_digest == ca_digest, (
        "ca/scripts/sign.py and api/scripts/sign.py have diverged. "
        "Both are baked into container images at /usr/local/bin/sign.py; "
        "apply every change to both copies."
    )
