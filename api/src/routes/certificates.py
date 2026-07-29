"""Certificate signing / revocation / listing endpoints.

Routes are intentionally thin — orchestrate validation, the subprocess
call, parsing, and persistence; let the supporting modules do the work.
"""
from __future__ import annotations

import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated

from fastapi import (
    APIRouter, Depends, File, Form, HTTPException, Query, Request,
    UploadFile, status,
)
from sqlmodel import Session, select

from ..auth import require_api_key
from ..ca_operations import (
    parse_certificate, revoke_serial, serial_to_hex, sign_csr, to_naive_utc,
    unhold_serial,
)
from ..config import Settings, get_settings
from ..csr_validator import validate_csr
from ..db import get_session
from ..exceptions import CertificateNotFoundError, CSRValidationError
from ..logging_config import get_logger
from ..models import (
    AuditLog, Certificate, CertificateProfile, CertificateStatus,
    RevocationReason,
)
from ..routes.metrics import certs_revoked, certs_signed, sign_duration
from ..schemas import (
    CertificateResponse, CertificatesListResponse, RevokeRequest, RevokeResponse,
)

logger = get_logger(__name__)

router = APIRouter(
    prefix="/api/v1",
    tags=["certificates"],
    dependencies=[Depends(require_api_key)],
)

# --- Allowed CSR upload MIME types ----------------------------------------
_ALLOWED_CSR_MIMES = frozenset(
    {
        "application/x-pem-file",
        "application/pkcs10",
        "application/octet-stream",
        "text/plain",
        "",  # some clients omit Content-Type
    }
)


def _client_ip(request: Request) -> str | None:
    """Return the originating IP — prefer X-Forwarded-For, else peer addr."""
    fwd = request.headers.get("x-forwarded-for")
    if fwd:
        # First value in the list is the original client.
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else None


# --------------------------------------------------------------------------- #
#  POST /api/v1/sign                                                          #
# --------------------------------------------------------------------------- #

@router.post("/sign", response_model=CertificateResponse)
async def sign_certificate(
    request: Request,
    session: Annotated[Session, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
    profile: Annotated[CertificateProfile, Form(...)],
    csr: Annotated[UploadFile, File(...)],
) -> CertificateResponse:
    """Sign a CSR and return the issued certificate.

    Body: multipart/form-data with ``csr`` (file) and ``profile`` (auth|sign).
    """
    # MIME guard.
    ctype = (csr.content_type or "").lower()
    if ctype not in _ALLOWED_CSR_MIMES:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported CSR content type: {ctype}",
        )

    # Size guard — read with cap.
    csr_bytes = await csr.read()
    if len(csr_bytes) > settings.max_csr_size:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"CSR exceeds {settings.max_csr_size} bytes",
        )
    if not csr_bytes:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Empty CSR")

    # Validate.
    result = validate_csr(csr_bytes)
    if not result.valid:
        # Track validation rejects in the audit log; don't bump the
        # ca_certificates_signed_total counter.
        session.add(
            AuditLog(
                event_type="csr_validation_failed",
                details={"profile": profile.value, "reason": result.error},
            )
        )
        session.commit()
        raise CSRValidationError(result.error or "unknown")

    # Sign — measured for the histogram.
    started = time.perf_counter()
    cert_pem = sign_csr(csr_bytes, profile.value, settings=settings)
    sign_duration.observe(time.perf_counter() - started)

    # Parse and persist.
    cert_obj = parse_certificate(cert_pem)
    serial_hex = serial_to_hex(cert_obj.serial_number)
    subject = cert_obj.subject.rfc4514_string()
    not_before = to_naive_utc(cert_obj.not_valid_before_utc)
    not_after = to_naive_utc(cert_obj.not_valid_after_utc)

    new_row = Certificate(
        serial=serial_hex,
        profile=profile,
        status=CertificateStatus.valid,
        subject_dn=subject,
        not_before=not_before,
        not_after=not_after,
        requester_ip=_client_ip(request),
    )
    session.add(new_row)
    session.add(
        AuditLog(
            event_type="cert_signed",
            serial=serial_hex,
            details={
                "profile": profile.value,
                "subject": subject,
                "client_ip": _client_ip(request),
            },
        )
    )
    session.commit()
    session.refresh(new_row)

    certs_signed.labels(profile=profile.value).inc()

    logger.info(
        "cert_signed",
        serial=serial_hex,
        profile=profile.value,
        subject=subject,
    )

    return CertificateResponse(
        serial=new_row.serial,
        profile=new_row.profile,
        status=new_row.status,
        subject_dn=new_row.subject_dn,
        certificate=cert_pem,
        issued_at=new_row.issued_at,
        revoked_at=new_row.revoked_at,
        not_before=new_row.not_before,
        not_after=new_row.not_after,
    )


# --------------------------------------------------------------------------- #
#  POST /api/v1/revoke/{serial}                                               #
# --------------------------------------------------------------------------- #

def _resolve_reason(
    body: RevokeRequest | None,
    query_reason: RevocationReason | None,
) -> RevocationReason:
    """Pick the reason out of the two channels callers may use.

    A JSON body suits the admin UI; a query parameter suits curl and the
    smoke test. Supporting both is fine — silently preferring one when
    they disagree is not, so that is a 400.
    """
    body_reason = body.reason if body is not None else None
    if (
        body_reason is not None
        and query_reason is not None
        and body_reason != query_reason
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Conflicting revocation reason: body says '{body_reason.value}', "
                f"query string says '{query_reason.value}'"
            ),
        )
    return body_reason or query_reason or RevocationReason.unspecified


@router.post("/revoke/{serial}", response_model=RevokeResponse)
def revoke_certificate(
    serial: str,
    request: Request,
    session: Annotated[Session, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
    body: RevokeRequest | None = None,
    query_reason: Annotated[
        RevocationReason | None,
        Query(alias="reason", description="RFC 5280 reason code."),
    ] = None,
) -> RevokeResponse:
    """Revoke an issued certificate by serial, with an optional reason.

    ``certificateHold`` suspends instead of revoking: the certificate is
    revoked in the CRL and OCSP, but ``POST /unhold/{serial}`` brings it
    back. A held certificate can still be escalated to a permanent reason.
    """
    cert = session.exec(select(Certificate).where(Certificate.serial == serial)).first()
    if cert is None:
        raise CertificateNotFoundError(serial)

    reason = _resolve_reason(body, query_reason)
    target = (
        CertificateStatus.hold
        if reason == RevocationReason.certificateHold
        else CertificateStatus.revoked
    )

    # Permanent revocation is final, and re-holding a held certificate is
    # a no-op — both return the state as it stands.
    if cert.status == CertificateStatus.revoked or cert.status == target:
        return RevokeResponse(status=cert.status, serial=serial, reason=cert.reason)

    revoke_serial(serial, reason=reason, settings=settings)

    cert.status = target
    cert.reason = reason
    cert.revoked_at = datetime.now(timezone.utc).replace(tzinfo=None)
    event = "cert_held" if target == CertificateStatus.hold else "cert_revoked"
    session.add(cert)
    session.add(
        AuditLog(
            event_type=event,
            serial=serial,
            details={"client_ip": _client_ip(request), "reason": reason.value},
        )
    )
    session.commit()

    certs_revoked.inc()
    logger.info(event, serial=serial, reason=reason.value)

    return RevokeResponse(status=target, serial=serial, reason=reason)


# --------------------------------------------------------------------------- #
#  POST /api/v1/unhold/{serial}                                               #
# --------------------------------------------------------------------------- #

@router.post("/unhold/{serial}", response_model=RevokeResponse)
def unhold_certificate(
    serial: str,
    request: Request,
    session: Annotated[Session, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> RevokeResponse:
    """Lift a certificateHold, returning the certificate to valid."""
    cert = session.exec(select(Certificate).where(Certificate.serial == serial)).first()
    if cert is None:
        raise CertificateNotFoundError(serial)
    if cert.status == CertificateStatus.valid:
        # Idempotent — nothing to lift.
        return RevokeResponse(status=cert.status, serial=serial)
    if cert.status == CertificateStatus.revoked:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Certificate {serial} is permanently revoked; only a "
                f"certificateHold can be lifted"
            ),
        )

    unhold_serial(serial, settings=settings)

    cert.status = CertificateStatus.valid
    cert.reason = None
    cert.revoked_at = None
    session.add(cert)
    session.add(
        AuditLog(
            event_type="cert_unheld",
            serial=serial,
            details={"client_ip": _client_ip(request)},
        )
    )
    session.commit()

    logger.info("cert_unheld", serial=serial)

    return RevokeResponse(status=CertificateStatus.valid, serial=serial)


# --------------------------------------------------------------------------- #
#  GET /api/v1/certificates                                                   #
# --------------------------------------------------------------------------- #

@router.get("/certificates", response_model=CertificatesListResponse)
def list_certificates(
    session: Annotated[Session, Depends(get_session)],
    status_filter: Annotated[
        CertificateStatus | None,
        Query(alias="status", description="Filter by lifecycle status."),
    ] = None,
    profile: Annotated[
        CertificateProfile | None,
        Query(description="Filter by signing profile."),
    ] = None,
    limit: Annotated[int, Query(ge=1, le=1000)] = 100,
) -> CertificatesListResponse:
    """List certificates, newest first, with optional filters."""
    stmt = select(Certificate)
    if status_filter is not None:
        stmt = stmt.where(Certificate.status == status_filter)
    if profile is not None:
        stmt = stmt.where(Certificate.profile == profile)
    stmt = stmt.order_by(Certificate.issued_at.desc()).limit(limit)  # type: ignore[attr-defined]

    rows = session.exec(stmt).all()
    return CertificatesListResponse(
        certificates=[
            CertificateResponse.model_validate(row, from_attributes=True)
            for row in rows
        ],
        count=len(rows),
    )


# --------------------------------------------------------------------------- #
#  GET /api/v1/certificate/{serial}                                           #
# --------------------------------------------------------------------------- #

@router.get("/certificate/{serial}", response_model=CertificateResponse)
def get_certificate(
    serial: str,
    session: Annotated[Session, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> CertificateResponse:
    """Return one certificate by serial, including the PEM blob if available."""
    row = session.exec(select(Certificate).where(Certificate.serial == serial)).first()
    if row is None:
        raise CertificateNotFoundError(serial)

    pem: str | None = None
    cert_path = Path(settings.ca_dir) / "newcerts" / f"{serial}.pem"
    if cert_path.is_file():
        try:
            pem = cert_path.read_text(encoding="utf-8")
        except OSError as exc:
            logger.warning("cert_pem_read_failed", serial=serial, error=str(exc))

    return CertificateResponse(
        serial=row.serial,
        profile=row.profile,
        status=row.status,
        subject_dn=row.subject_dn,
        certificate=pem,
        issued_at=row.issued_at,
        revoked_at=row.revoked_at,
        reason=row.reason,
        not_before=row.not_before,
        not_after=row.not_after,
    )
