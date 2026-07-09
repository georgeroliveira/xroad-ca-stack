"""First-run CA setup — public endpoints used by the setup wizard."""
from __future__ import annotations

import re
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator

from ..ca_init import CaIdentity, initialize_ca, is_ca_initialized, read_identity
from ..config import Settings, get_settings
from ..exceptions import CAOperationError
from ..logging_config import get_logger

logger = get_logger(__name__)

router = APIRouter(prefix="/api/v1/setup", tags=["setup"])

_NAME_RE = re.compile(r"^[\w .,\-()/]+$", re.UNICODE)


class CaIdentityResponse(BaseModel):
    """CA identity returned to the admin UI."""

    organization: str
    ca_common_name: str
    ocsp_common_name: str
    tsa_common_name: str
    initialized_at: str | None = None


class SetupStatusResponse(BaseModel):
    """Whether the CA has been bootstrapped."""

    initialized: bool
    identity: CaIdentityResponse | None = None


class SetupInitializeRequest(BaseModel):
    """Payload for the first-run setup wizard."""

    organization: str = Field(..., min_length=2, max_length=128)
    ca_common_name: str | None = Field(default=None, min_length=2, max_length=128)
    ocsp_common_name: str | None = Field(default=None, min_length=2, max_length=128)
    tsa_common_name: str | None = Field(default=None, min_length=2, max_length=128)

    @field_validator("organization", "ca_common_name", "ocsp_common_name", "tsa_common_name")
    @classmethod
    def _validate_name_chars(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("must not be blank")
        if not _NAME_RE.match(cleaned):
            raise ValueError("contains invalid characters")
        return cleaned

    def to_identity(self) -> CaIdentity:
        org = self.organization.strip()
        return CaIdentity(
            organization=org,
            ca_common_name=(self.ca_common_name or f"{org} CA Root").strip(),
            ocsp_common_name=(self.ocsp_common_name or f"{org} OCSP").strip(),
            tsa_common_name=(self.tsa_common_name or f"{org} TSA").strip(),
        )


class SetupInitializeResponse(BaseModel):
    """Result of a successful bootstrap."""

    status: str = "initialized"
    identity: CaIdentityResponse


def _identity_response(identity: CaIdentity) -> CaIdentityResponse:
    initialized_at = (
        identity.initialized_at.isoformat() if identity.initialized_at else None
    )
    return CaIdentityResponse(
        organization=identity.organization,
        ca_common_name=identity.ca_common_name,
        ocsp_common_name=identity.ocsp_common_name,
        tsa_common_name=identity.tsa_common_name,
        initialized_at=initialized_at,
    )


@router.get("/status", response_model=SetupStatusResponse)
def setup_status(
    settings: Annotated[Settings, Depends(get_settings)],
) -> SetupStatusResponse:
    """Return whether the CA has been initialized (no auth required)."""
    initialized = is_ca_initialized(settings)
    identity = read_identity(settings) if initialized else None
    return SetupStatusResponse(
        initialized=initialized,
        identity=_identity_response(identity) if identity else None,
    )


@router.post("/initialize", response_model=SetupInitializeResponse)
def setup_initialize(
    body: SetupInitializeRequest,
    settings: Annotated[Settings, Depends(get_settings)],
) -> SetupInitializeResponse:
    """Bootstrap the CA from the setup wizard (only before first init)."""
    if is_ca_initialized(settings):
        raise CAOperationError(
            "CA is already initialized",
            status_code=409,
            detail="setup is only available before the first certificate is issued",
        )

    identity = initialize_ca(body.to_identity(), settings=settings)
    logger.info("setup_wizard_complete", organization=identity.organization)
    return SetupInitializeResponse(identity=_identity_response(identity))
