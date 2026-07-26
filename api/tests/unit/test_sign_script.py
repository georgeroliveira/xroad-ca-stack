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

import pytest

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
