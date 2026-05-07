"""Prometheus metrics endpoint and counter/histogram/gauge definitions.

Defined at module top-level so other modules (middleware, route handlers)
can ``from .routes.metrics import certs_signed`` to bump them.
"""
from __future__ import annotations

from fastapi import APIRouter, Response
from prometheus_client import (
    CONTENT_TYPE_LATEST,
    Counter,
    Gauge,
    Histogram,
    generate_latest,
)

# --- Counters / histograms / gauges ----------------------------------------

certs_signed = Counter(
    "ca_certificates_signed_total",
    "Number of certificates signed since process start.",
    labelnames=["profile"],
)

certs_revoked = Counter(
    "ca_certificates_revoked_total",
    "Number of certificates revoked since process start.",
)

sign_duration = Histogram(
    "ca_sign_duration_seconds",
    "Time spent in sign_csr() including subprocess + parse + persist.",
    buckets=(0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 30.0),
)

api_requests = Counter(
    "ca_api_requests_total",
    "API request count, labelled by endpoint template, method, and status.",
    labelnames=["endpoint", "method", "status"],
)

certs_valid_gauge = Gauge(
    "ca_certificates_valid",
    "Currently valid certificates (sampled at /metrics scrape time).",
)

# --- Router ----------------------------------------------------------------

router = APIRouter(tags=["observability"])


@router.get("/metrics", include_in_schema=False)
def metrics() -> Response:
    """Expose metrics in the Prometheus text exposition format."""
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)
