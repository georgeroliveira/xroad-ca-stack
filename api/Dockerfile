# --------------------------------------------------------------------- #
#  X-Road CA API — multi-stage build                                    #
#                                                                       #
#   * Stage `builder`     — installs Python deps into an isolated path. #
#   * Stage `production`  — slim runtime image; non-root; gunicorn.     #
# --------------------------------------------------------------------- #

# ===== Stage: builder ================================================
# Build context is the repository root (see docker-compose.yml).
FROM python:3.11-slim AS builder

ENV PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_ROOT_USER_ACTION=ignore

RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential \
        libpq-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /build
COPY api/pyproject.toml ./
# We only want runtime deps in the production image — install them into a
# dedicated prefix so we can copy a clean tree across to the next stage.
RUN pip install --upgrade pip \
 && pip install --prefix=/install \
        "fastapi==0.115.0" \
        "uvicorn[standard]==0.30.6" \
        "gunicorn==22.0.0" \
        "sqlmodel==0.0.22" \
        "psycopg2-binary==2.9.9" \
        "pydantic==2.9.0" \
        "pydantic-settings==2.5.0" \
        "structlog==24.4.0" \
        "cryptography==43.0.0" \
        "prometheus-client==0.20.0" \
        "python-multipart==0.0.10"

# ===== Stage: production ============================================
FROM python:3.11-slim AS production

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONPATH=/app \
    PORT=8888

# Runtime system deps only — openssl for ca_operations, libpq for psycopg2,
# curl for healthcheck.
RUN apt-get update && apt-get install -y --no-install-recommends \
        openssl \
        libpq5 \
        curl \
    && rm -rf /var/lib/apt/lists/*

# Non-root runtime user.
RUN groupadd --system --gid 1000 app \
 && useradd  --system --uid 1000 --gid app --create-home --home-dir /home/app app

# Bring deps from builder.
COPY --from=builder /install /usr/local

WORKDIR /app

# Application code.
COPY --chown=app:app api/src/         ./src/
COPY --chown=app:app api/migrations/  ./migrations/

# CA-side helper scripts (sign / revoke / bootstrap). Live in /usr/local/bin
# so routes can shell out without depending on the shared volume layout.
COPY --chown=app:app api/scripts/sign.py    /usr/local/bin/sign.py
COPY --chown=app:app api/scripts/revoke.py  /usr/local/bin/revoke.py
COPY --chown=app:app ca/init.sh             /usr/local/bin/ca-init.sh
RUN chmod +x /usr/local/bin/sign.py /usr/local/bin/revoke.py /usr/local/bin/ca-init.sh

USER app

EXPOSE 8888

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl --fail --silent http://localhost:8888/health || exit 1

# Two workers is plenty for the documented load (<100 certs/month).
# UvicornWorker gives us async-capable workers under gunicorn's process
# supervision.
CMD ["gunicorn", "src.main:app", \
     "--bind", "0.0.0.0:8888", \
     "--workers", "2", \
     "--worker-class", "uvicorn.workers.UvicornWorker", \
     "--access-logfile", "-", \
     "--error-logfile",  "-", \
     "--timeout", "60", \
     "--graceful-timeout", "30"]
