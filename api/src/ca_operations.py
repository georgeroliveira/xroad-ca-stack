"""Subprocess wrappers around sign.py / revoke.py.

These functions are the only place in the codebase that shells out to
``openssl ca``. Routes call them; tests mock ``subprocess.run``.
"""
from __future__ import annotations

import subprocess
from datetime import datetime, timezone
from pathlib import Path

from cryptography import x509

from .config import Settings, get_settings
from .exceptions import CAOperationError
from .logging_config import get_logger
from .models import RevocationReason

logger = get_logger(__name__)


def sign_csr(
    csr_data: bytes,
    profile: str,
    *,
    settings: Settings | None = None,
) -> str:
    """Run sign.py with the supplied CSR. Return PEM-encoded certificate.

    Raises:
        CAOperationError: subprocess timed out, returned non-zero, or the
            sign script wasn't found on disk.
    """
    cfg = settings or get_settings()
    sign_path = Path(cfg.sign_script)
    if not sign_path.is_file():
        # Internal config error, not the caller's fault.
        logger.error("sign_script_missing", path=str(sign_path))
        raise CAOperationError(
            "Signing service is not configured correctly",
            status_code=503,
            detail=f"sign script missing: {sign_path}",
        )

    try:
        result = subprocess.run(
            ["python3", str(sign_path), profile],
            input=csr_data,
            capture_output=True,
            timeout=cfg.subprocess_timeout_seconds,
            check=False,
        )
    except subprocess.TimeoutExpired:
        logger.error("sign_subprocess_timeout", profile=profile)
        raise CAOperationError(
            "Signing timed out",
            status_code=504,
            detail="sign.py exceeded the configured timeout",
        ) from None

    if result.returncode != 0:
        stderr = result.stderr.decode("utf-8", errors="replace").strip()
        logger.error(
            "sign_subprocess_failed",
            profile=profile,
            returncode=result.returncode,
            stderr=stderr[:1000],  # cap to avoid log explosion
        )
        raise CAOperationError(
            "Certificate signing failed",
            status_code=400 if "validation" in stderr.lower() else 500,
            detail=stderr,
        )

    return result.stdout.decode("utf-8")


def _run_revoke_script(
    args: list[str],
    *,
    serial: str,
    action: str,
    settings: Settings | None,
) -> None:
    """Invoke revoke.py with ``args``. Raises ``CAOperationError`` on failure.

    ``action`` is only used to label logs and error messages ("Revocation",
    "Hold removal"), so both entry points read sensibly in an incident.
    """
    cfg = settings or get_settings()
    revoke_path = Path(cfg.revoke_script)
    if not revoke_path.is_file():
        logger.error("revoke_script_missing", path=str(revoke_path))
        raise CAOperationError(
            f"{action} service is not configured correctly",
            status_code=503,
            detail=f"revoke script missing: {revoke_path}",
        )

    try:
        result = subprocess.run(
            ["python3", str(revoke_path), *args],
            capture_output=True,
            timeout=cfg.subprocess_timeout_seconds,
            check=False,
        )
    except subprocess.TimeoutExpired:
        logger.error("revoke_subprocess_timeout", serial=serial, action=action)
        raise CAOperationError(
            f"{action} timed out",
            status_code=504,
            detail="revoke.py exceeded the configured timeout",
        ) from None

    if result.returncode != 0:
        stderr = result.stderr.decode("utf-8", errors="replace").strip()
        logger.error(
            "revoke_subprocess_failed",
            serial=serial,
            action=action,
            returncode=result.returncode,
            stderr=stderr[:1000],
        )
        raise CAOperationError(
            f"{action} failed",
            status_code=500,
            detail=stderr,
        )


def revoke_serial(
    serial: str,
    *,
    reason: RevocationReason = RevocationReason.unspecified,
    settings: Settings | None = None,
) -> None:
    """Revoke a certificate, recording an RFC 5280 reason code.

    ``certificateHold`` suspends rather than revokes: the certificate can
    be brought back with :func:`unhold_serial`.
    """
    _run_revoke_script(
        [serial, "--reason", reason.value],
        serial=serial,
        action="Revocation",
        settings=settings,
    )


def unhold_serial(serial: str, *, settings: Settings | None = None) -> None:
    """Lift a certificateHold, returning the certificate to valid."""
    _run_revoke_script(
        ["--unhold", serial],
        serial=serial,
        action="Hold removal",
        settings=settings,
    )


# --------------------------------------------------------------------------- #
#  Helpers used by the routes                                                 #
# --------------------------------------------------------------------------- #

def parse_certificate(pem: str) -> x509.Certificate:
    """Parse a PEM-encoded certificate into a cryptography object.

    Raises ``CAOperationError`` if the certificate doesn't parse.
    """
    try:
        return x509.load_pem_x509_certificate(pem.encode("utf-8"))
    except (ValueError, TypeError) as exc:
        raise CAOperationError(
            "Issued certificate could not be parsed",
            status_code=500,
            detail=str(exc),
        ) from exc


def serial_to_hex(serial_int: int) -> str:
    """Format a serial the way OpenSSL writes it in index.txt and newcerts/.

    OpenSSL always emits an even number of uppercase hex digits, so
    serial 14 becomes ``0E`` and the issued certificate lands in
    ``newcerts/0E.pem``. The previous implementation used a bare
    ``format(int, "X")`` and produced ``E``; every lookup that maps a
    stored serial back to ``newcerts/<serial>.pem`` therefore missed,
    which broke revocation and made the API return a null PEM for
    every certificate.

    Rows written before this fix are normalised by migration
    ``002_normalize_serial_padding``.
    """
    hex_serial = format(serial_int, "X")
    return hex_serial if len(hex_serial) % 2 == 0 else f"0{hex_serial}"


def to_naive_utc(dt: datetime) -> datetime:
    """Convert any datetime (naive or aware) to a naive UTC datetime.

    Postgres columns store TIMESTAMP WITHOUT TIME ZONE; cryptography
    returns aware datetimes — strip the tzinfo after converting to UTC.
    """
    if dt.tzinfo is None:
        return dt
    return dt.astimezone(timezone.utc).replace(tzinfo=None)
