"""Unit tests for ``src.csr_validator.validate_csr``."""
from __future__ import annotations

from typing import Any

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from cryptography.x509.oid import NameOID

from src.csr_validator import validate_csr


def test_valid_csr_passes(valid_csr_pem: bytes) -> None:
    res = validate_csr(valid_csr_pem)
    assert res.valid is True
    assert res.error is None


def test_empty_input_rejected() -> None:
    res = validate_csr(b"")
    assert res.valid is False
    assert "Empty" in (res.error or "")


def test_malformed_pem_rejected() -> None:
    res = validate_csr(b"-----BEGIN CERTIFICATE REQUEST-----\nnotbase64\n-----END CERTIFICATE REQUEST-----\n")
    assert res.valid is False
    assert "Malformed" in (res.error or "")


def test_missing_country_rejected(make_csr: Any) -> None:
    res = validate_csr(make_csr(country=None))
    assert res.valid is False
    assert "Missing required DN attribute: C" in (res.error or "")


def test_missing_organization_rejected(make_csr: Any) -> None:
    res = validate_csr(make_csr(organization=None))
    assert res.valid is False
    assert "Missing required DN attribute: O" in (res.error or "")


def test_missing_common_name_rejected(make_csr: Any) -> None:
    res = validate_csr(make_csr(common_name=None))
    assert res.valid is False
    assert "Missing required DN attribute: CN" in (res.error or "")


def test_rsa_below_minimum_rejected(make_csr: Any) -> None:
    res = validate_csr(make_csr(key_size=1024))
    assert res.valid is False
    assert "RSA key size 1024" in (res.error or "")


def test_invalid_signature_rejected(make_csr: Any) -> None:
    res = validate_csr(make_csr(invalidate_signature=True))
    assert res.valid is False
    # Either the signature check fails or the bit-flip corrupted parsing.
    assert ("signature is invalid" in (res.error or "")
            or "Malformed" in (res.error or ""))


def test_der_encoded_csr_accepted() -> None:
    """validate_csr should auto-detect DER-encoded CSRs."""
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    csr = (
        x509.CertificateSigningRequestBuilder()
        .subject_name(x509.Name([
            x509.NameAttribute(NameOID.COUNTRY_NAME, "BR"),
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Test"),
            x509.NameAttribute(NameOID.COMMON_NAME, "der.xroad.local"),
        ]))
        .sign(key, hashes.SHA256())
    )
    der = csr.public_bytes(serialization.Encoding.DER)

    res = validate_csr(der)
    assert res.valid is True


def test_ec_p256_csr_accepted() -> None:
    """An EC P-256 CSR should pass — 256 ≥ MIN_EC_BITS."""
    key = ec.generate_private_key(ec.SECP256R1())
    csr = (
        x509.CertificateSigningRequestBuilder()
        .subject_name(x509.Name([
            x509.NameAttribute(NameOID.COUNTRY_NAME, "BR"),
            x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Test"),
            x509.NameAttribute(NameOID.COMMON_NAME, "ec.xroad.local"),
        ]))
        .sign(key, hashes.SHA256())
    )
    res = validate_csr(csr.public_bytes(serialization.Encoding.PEM))
    assert res.valid is True


@pytest.mark.parametrize("missing", ["country", "organization", "common_name"])
def test_required_attrs_individually(make_csr: Any, missing: str) -> None:
    """Parametric coverage: every required field, removed in turn."""
    kwargs = {missing: None}
    res = validate_csr(make_csr(**kwargs))
    assert res.valid is False
    assert "Missing required DN attribute" in (res.error or "")
