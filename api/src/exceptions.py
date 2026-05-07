"""Domain exceptions and FastAPI exception handlers.

Production-mode handlers never leak internal paths or stack traces.
"""
from __future__ import annotations

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from .config import get_settings
from .logging_config import get_logger

logger = get_logger(__name__)


# --------------------------------------------------------------------------- #
#  Domain exceptions                                                          #
# --------------------------------------------------------------------------- #

class CAOperationError(Exception):
    """Raised when a sign/revoke subprocess fails or times out.

    The ``public_message`` is what the client sees; ``detail`` stays in the
    structured log only.
    """

    def __init__(
        self,
        public_message: str,
        *,
        status_code: int = status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail: str | None = None,
    ) -> None:
        super().__init__(public_message)
        self.public_message = public_message
        self.status_code = status_code
        self.detail = detail


class CSRValidationError(Exception):
    """Raised when CSR fails validation rules."""

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class CertificateNotFoundError(Exception):
    """Raised when a serial is requested that does not exist in the DB."""

    def __init__(self, serial: str) -> None:
        super().__init__(f"Certificate not found: {serial}")
        self.serial = serial


# --------------------------------------------------------------------------- #
#  Handlers                                                                   #
# --------------------------------------------------------------------------- #

def register_exception_handlers(app: FastAPI) -> None:
    """Register the application's exception handlers on ``app``."""

    settings = get_settings()
    is_prod = settings.is_production

    @app.exception_handler(CAOperationError)
    async def _ca_op_error(_: Request, exc: CAOperationError) -> JSONResponse:
        logger.error(
            "ca_operation_failed",
            public_message=exc.public_message,
            detail=exc.detail,
            status_code=exc.status_code,
        )
        body: dict[str, str] = {"error": exc.public_message}
        if not is_prod and exc.detail:
            body["details"] = exc.detail
        return JSONResponse(status_code=exc.status_code, content=body)

    @app.exception_handler(CSRValidationError)
    async def _csr_validation_error(_: Request, exc: CSRValidationError) -> JSONResponse:
        logger.info("csr_validation_failed", reason=exc.message)
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content={"error": f"CSR validation failed: {exc.message}"},
        )

    @app.exception_handler(CertificateNotFoundError)
    async def _not_found(_: Request, exc: CertificateNotFoundError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"error": str(exc)},
        )

    @app.exception_handler(RequestValidationError)
    async def _request_validation(
        _: Request, exc: RequestValidationError
    ) -> JSONResponse:
        # Pydantic validation errors — be terse in production.
        if is_prod:
            return JSONResponse(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                content={"error": "Invalid request"},
            )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"error": "Invalid request", "details": exc.errors()},
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http_exc(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": str(exc.detail) if exc.detail else "Request failed"},
        )

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception) -> JSONResponse:
        # Last line of defence — log fully, return generic message.
        logger.exception("unhandled_exception", error_type=type(exc).__name__)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"error": "Internal server error"},
        )
