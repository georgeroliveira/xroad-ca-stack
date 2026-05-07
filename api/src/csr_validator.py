"""CSR validation — pure functions, no FastAPI imports.

Easy to unit-test in isolation. Returns a result object rather than
raising, so callers can choose how to surface errors (HTTP, log, etc.).
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Final

from cryptography import x509
from cryptography.hazmat.primitives.asymmetric import ec, rsa

# Wire-format short-name → cryptography NameOID. The error message we
# bubble up uses the short form because that's what users type in
# `openssl req -subj`.
REQUIRED_DN_ATTRS: Final[dict[str, x509.ObjectIdentifier]] = {
    "C":  x509.NameOID.COUNTRY_NAME,
    "O":  x509.NameOID.ORGANIZATION_NAME,
    "CN": x509.NameOID.COMMON_NAME,
}

MIN_RSA_BITS: Final = 2048
MIN_EC_BITS:  Final = 256


@dataclass(frozen=True, slots=True)
class CSRValidationResult:
    """Outcome of a single CSR validation attempt."""

    valid: bool
    error: str | None = None


def _load_csr(csr_bytes: bytes) -> x509.CertificateSigningRequest:
    """Parse a CSR. Try PEM first, then DER. Raises ``ValueError`` on failure."""
    if b"BEGIN CERTIFICATE REQUEST" in csr_bytes:
        return x509.load_pem_x509_csr(csr_bytes)
    return x509.load_der_x509_csr(csr_bytes)


def _check_key_strength(csr: x509.CertificateSigningRequest) -> str | None:
    """Return an error string if the public key is too weak, else None."""
    pk = csr.public_key()
    if isinstance(pk, rsa.RSAPublicKey):
        if pk.key_size < MIN_RSA_BITS:
            return f"RSA key size {pk.key_size} is below minimum {MIN_RSA_BITS}"
        return None
    if isinstance(pk, ec.EllipticCurvePublicKey):
        if pk.curve.key_size < MIN_EC_BITS:
            return f"EC curve {pk.curve.name} is below minimum {MIN_EC_BITS} bits"
        return None
    return f"Unsupported key type: {type(pk).__name__}"


def _check_required_dn(csr: x509.CertificateSigningRequest) -> str | None:
    """Verify required DN attributes (C, O, CN) are present."""
    subject = csr.subject
    for short_name, oid in REQUIRED_DN_ATTRS.items():
        if not subject.get_attributes_for_oid(oid):
            return f"Missing required DN attribute: {short_name}"
    return None


def validate_csr(csr_bytes: bytes) -> CSRValidationResult:
    """Validate a PEM- or DER-encoded CSR.

    Checks (in order):

    1. The CSR parses cleanly.
    2. Key strength meets the minimum (RSA ≥ 2048, EC ≥ 256).
    3. Required DN attributes (C, O, CN) are present.
    4. The CSR self-signature verifies.

    Never raises. Returns ``CSRValidationResult(valid=True)`` on success.
    """
    if not csr_bytes:
        return CSRValidationResult(valid=False, error="Empty CSR")

    try:
        csr = _load_csr(csr_bytes)
    except (ValueError, TypeError) as exc:
        return CSRValidationResult(valid=False, error=f"Malformed CSR: {exc}")

    if (err := _check_key_strength(csr)) is not None:
        return CSRValidationResult(valid=False, error=err)

    if (err := _check_required_dn(csr)) is not None:
        return CSRValidationResult(valid=False, error=err)

    if not csr.is_signature_valid:
        return CSRValidationResult(valid=False, error="CSR signature is invalid")

    return CSRValidationResult(valid=True)
