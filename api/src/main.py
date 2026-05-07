"""FastAPI application factory.

The module-level ``app`` is what gunicorn imports
(``gunicorn src.main:app``). The ``create_app`` factory exists to make
testing trivial — tests build their own app with overrides.
"""
from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI

from . import __version__
from .config import Settings, get_settings
from .db import init_engine, run_migrations
from .exceptions import register_exception_handlers
from .logging_config import configure_logging, get_logger
from .middleware import request_context_middleware, request_id_response_header
from .routes import certificates, health, metrics, stats


def _docs_urls(settings: Settings) -> tuple[str | None, str | None]:
    """Return (docs_url, redoc_url) — hidden in production."""
    if settings.is_production:
        return None, None
    return "/docs", "/redoc"


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Startup/shutdown sequence.

    On startup we open the engine and run any pending migrations. On
    shutdown SQLAlchemy disposes of the connection pool automatically
    when the engine is GC'd.
    """
    settings = get_settings()
    log = get_logger("startup")
    log.info("startup_begin", version=__version__, environment=settings.environment)
    init_engine(settings)
    applied = run_migrations()
    log.info(
        "startup_ready",
        migrations_applied=applied,
        log_level=settings.log_level,
    )
    yield
    log.info("shutdown_complete")


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the FastAPI app and wire middleware, handlers, and routes."""
    cfg = settings or get_settings()
    configure_logging(cfg.log_level)

    docs_url, redoc_url = _docs_urls(cfg)

    application = FastAPI(
        title="X-Road CA API",
        version=__version__,
        description=(
            "REST API for the X-Road Test CA. All `/api/v1/*` endpoints "
            "require an `X-API-Key` header."
        ),
        docs_url=docs_url,
        redoc_url=redoc_url,
        openapi_url="/openapi.json",
        lifespan=lifespan,
    )

    # Middleware order: outermost first (top of stack runs last on response).
    application.middleware("http")(request_id_response_header)
    application.middleware("http")(request_context_middleware)

    register_exception_handlers(application)

    # Routes.
    application.include_router(health.router)
    application.include_router(metrics.router)
    application.include_router(stats.router)
    application.include_router(certificates.router)

    return application


# gunicorn entry point.
app = create_app()
