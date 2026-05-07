"""structlog setup — single-line JSON to stdout.

Docker captures stdout. The external Loki / Promtail stack ingests from
there. We don't write log files in this service.
"""
from __future__ import annotations

import logging
import sys
from typing import Any

import structlog


def configure_logging(level: str = "INFO") -> None:
    """Configure stdlib logging and structlog to emit one-line JSON.

    Idempotent — calling twice is a no-op for the second call.
    """
    log_level = getattr(logging, level.upper(), logging.INFO)

    # Stdlib logging routes everything through structlog's processor chain.
    logging.basicConfig(
        format="%(message)s",
        stream=sys.stdout,
        level=log_level,
    )
    # Quieten noisy third-party loggers.
    for noisy in ("uvicorn.access", "sqlalchemy.engine"):
        logging.getLogger(noisy).setLevel(logging.WARNING)

    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso", utc=True),
            structlog.processors.StackInfoRenderer(),
            structlog.processors.format_exc_info,
            _redact_secrets,
            structlog.processors.JSONRenderer(sort_keys=True),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(log_level),
        logger_factory=structlog.PrintLoggerFactory(file=sys.stdout),
        cache_logger_on_first_use=True,
    )


_REDACT_KEYS = frozenset(
    {"api_key", "x-api-key", "x_api_key", "password", "db_password", "authorization"}
)


def _redact_secrets(_: Any, __: str, event_dict: dict[str, Any]) -> dict[str, Any]:
    """Replace sensitive values in log records with ``"***"``.

    A best-effort defence: we strip well-known keys (api_key, password,
    authorization headers) before the JSON renderer sees them. Code should
    still avoid passing secrets to loggers in the first place.
    """
    for key in list(event_dict.keys()):
        if key.lower() in _REDACT_KEYS:
            event_dict[key] = "***"
    return event_dict


def get_logger(name: str | None = None) -> structlog.stdlib.BoundLogger:
    """Convenience accessor for a bound logger."""
    return structlog.get_logger(name)
