"""GET /api/v1/stats — high-level CA counters."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlmodel import Session, select

from ..auth import require_api_key
from ..db import get_session
from ..models import Certificate, CertificateProfile, CertificateStatus
from ..routes.metrics import certs_valid_gauge
from ..schemas import StatsResponse

router = APIRouter(
    prefix="/api/v1",
    tags=["stats"],
    dependencies=[Depends(require_api_key)],
)


@router.get("/stats", response_model=StatsResponse)
def get_stats(
    session: Annotated[Session, Depends(get_session)],
) -> StatsResponse:
    """Return counts grouped by status and profile.

    A single SQL pass with conditional aggregation. The valid count is
    also published via the Prometheus gauge so external monitoring sees
    the same number.
    """
    valid_case = func.count().filter(Certificate.status == CertificateStatus.valid)
    revoked_case = func.count().filter(Certificate.status == CertificateStatus.revoked)
    held_case = func.count().filter(Certificate.status == CertificateStatus.hold)
    auth_case = func.count().filter(Certificate.profile == CertificateProfile.auth)
    sign_case = func.count().filter(Certificate.profile == CertificateProfile.sign)

    stmt = select(
        func.count().label("total"),
        valid_case.label("valid"),
        revoked_case.label("revoked"),
        held_case.label("held"),
        auth_case.label("auth"),
        sign_case.label("sign"),
    )
    row = session.exec(stmt).one()
    total, valid, revoked, held, auth_count, sign_count = row

    certs_valid_gauge.set(valid)

    return StatsResponse(
        total_certificates=total,
        valid_certificates=valid,
        revoked_certificates=revoked,
        held_certificates=held,
        auth_certificates=auth_count,
        sign_certificates=sign_count,
    )
