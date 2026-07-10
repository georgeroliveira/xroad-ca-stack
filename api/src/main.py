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
from .routes import audit, certificates, health, metrics, setup, stats


def _docs_urls(settings: Settings) -> tuple[str | None, str | None]:
    """Return (docs_url, redoc_url) — always available for internal admin use."""
    return "/docs", "/redoc"


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the FastAPI app and wire middleware, handlers, and routes."""
    cfg = settings or get_settings()
    configure_logging(cfg.log_level)

    docs_url, redoc_url = _docs_urls(cfg)

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        """Startup/shutdown sequence.

        Tests pass ``environment=test`` and inject an in-memory SQLite engine
        via ``reset_engine_for_tests`` — skip Postgres migrations in that mode.
        """
        log = get_logger("startup")
        log.info("startup_begin", version=__version__, environment=cfg.environment)
        if cfg.environment != "test":
            init_engine(cfg)
            applied = run_migrations()
            log.info(
                "startup_ready",
                migrations_applied=applied,
                log_level=cfg.log_level,
            )
        else:
            log.info("startup_ready", migrations_applied=[], log_level=cfg.log_level)
        yield
        log.info("shutdown_complete")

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
    application.include_router(setup.router)
    application.include_router(stats.router)
    application.include_router(audit.router)
    application.include_router(certificates.router)

    return application


# gunicorn entry point.
app = create_app()
