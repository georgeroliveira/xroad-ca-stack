"""Deep health check.

Returns ``healthy`` only when DB, CA filesystem, and OpenSSL are all
reachable. Used by Docker's HEALTHCHECK and the frontend status pill.
"""
from __future__ import annotations

import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import text
from sqlmodel import Session

from ..config import Settings, get_settings
from ..db import get_session
from ..logging_config import get_logger
from ..schemas import HealthResponse

logger = get_logger(__name__)
router = APIRouter(tags=["observability"])


def _check_db(session: Session) -> str:
    try:
        session.exec(text("SELECT 1"))  # type: ignore[call-overload]
        return "ok"
    except Exception as exc:  # noqa: BLE001
        logger.warning("health_db_failed", error=str(exc))
        return "fail"


def _check_ca_filesystem(ca_dir: str) -> str:
    cnf = Path(ca_dir) / "CA.cnf"
    return "ok" if cnf.is_file() else "fail"


def _check_openssl() -> str:
    try:
        result = subprocess.run(
            ["openssl", "version"],
            capture_output=True,
            timeout=2,
            check=False,
        )
        return "ok" if result.returncode == 0 else "fail"
    except (subprocess.TimeoutExpired, FileNotFoundError, OSError) as exc:
        logger.warning("health_openssl_failed", error=str(exc))
        return "fail"


@router.get(
    "/health",
    response_model=HealthResponse,
    responses={503: {"model": HealthResponse}},
)
def health(
    response: Response,
    session: Annotated[Session, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> HealthResponse:
    """Aggregate health of dependencies."""
    checks: dict[str, str] = {
        "database":      _check_db(session),
        "ca_filesystem": _check_ca_filesystem(settings.ca_dir),
        "openssl":       _check_openssl(),
    }
    overall = "healthy" if all(v == "ok" for v in checks.values()) else "unhealthy"
    if overall != "healthy":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return HealthResponse(
        status=overall,
        timestamp=datetime.now(timezone.utc).replace(tzinfo=None),
        checks=checks,
    )
