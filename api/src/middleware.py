"""HTTP middlewares — request_id propagation, structured access log, metrics."""
from __future__ import annotations

import time
import uuid
from collections.abc import Awaitable, Callable

import structlog
from fastapi import Request, Response

from .logging_config import get_logger

# Importing here keeps a single Counter instance shared across the app.
from .routes.metrics import api_requests

logger = get_logger("http")


async def request_context_middleware(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    """Inject ``request.state.request_id`` and emit one access-log line.

    The request_id is bound to structlog's contextvars so any log line
    emitted while handling this request automatically carries it.
    """
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    request.state.request_id = request_id

    structlog.contextvars.clear_contextvars()
    structlog.contextvars.bind_contextvars(
        request_id=request_id,
        method=request.method,
        path=request.url.path,
        client=request.client.host if request.client else None,
    )

    start = time.perf_counter()
    status_code = 500
    try:
        response = await call_next(request)
        status_code = response.status_code
        return response
    finally:
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        logger.info(
            "http_request",
            status=status_code,
            duration_ms=round(elapsed_ms, 2),
        )
        # Bucket by route template (e.g. "/api/v1/certificate/{serial}") so
        # we don't blow up the metric cardinality on serial values.
        endpoint = _route_template(request) or request.url.path
        api_requests.labels(
            endpoint=endpoint,
            method=request.method,
            status=str(status_code),
        ).inc()


def add_request_id_header(response: Response, request_id: str) -> None:
    """Attach the X-Request-ID header to a response."""
    response.headers["X-Request-ID"] = request_id


def _route_template(request: Request) -> str | None:
    """Return the route template for the matched endpoint, or None."""
    route = request.scope.get("route")
    if route is not None and hasattr(route, "path"):
        return str(route.path)
    return None


async def request_id_response_header(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
) -> Response:
    """Echo the request_id back to the client as ``X-Request-ID``."""
    response = await call_next(request)
    rid = getattr(request.state, "request_id", None)
    if rid:
        response.headers["X-Request-ID"] = rid
    # Hide the default `Server: uvicorn` banner. Starlette's
    # MutableHeaders supports `__contains__` and `__delitem__` but not
    # `.pop()` — the official idiom is the two-step in/del.
    if "server" in response.headers:
        del response.headers["server"]
    return response
