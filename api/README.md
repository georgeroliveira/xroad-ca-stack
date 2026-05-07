# X-Road CA REST API

FastAPI service that wraps the bundled `sign.py` / `revoke.py` helpers
with HTTP, persists certificate metadata in Postgres, exposes
Prometheus metrics, and emits structured JSON logs.

Production stack:

- Python 3.11
- FastAPI 0.115 + uvicorn workers under gunicorn 22
- SQLModel 0.0.22 over psycopg2
- structlog 24 (JSON to stdout)
- prometheus-client 0.20
- cryptography 43 (CSR / certificate parsing)

---

## Local development (without Docker)

```bash
cd api
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -e ".[dev]"
cp .env.example .env                # then edit secrets
```

You'll need a Postgres reachable at the host/port in `.env`. The
quickest way is to bring up just the DB from the project root:

```bash
docker-compose up -d ca-db
```

Then run the API directly (with auto-reload) against it:

```bash
ENVIRONMENT=development uvicorn src.main:app --reload --port 8888
```

Visit:

- `http://localhost:8888/docs` — Swagger UI (development only)
- `http://localhost:8888/health` — deep health check
- `http://localhost:8888/metrics` — Prometheus exposition

## Tests

```bash
pip install -e ".[dev]"
pytest --cov=src --cov-report=term-missing
mypy src/
ruff check src/
```

Tests use an in-memory SQLite DB and mock all subprocess calls — no
Postgres or sign.py/revoke.py needed.

## Deployment (Docker)

```bash
docker network create monitoring 2>/dev/null || true   # one-time
docker-compose build --no-cache ca-api
docker-compose up -d ca-api
```

The `monitoring` network is **external** so a separate
Prometheus/Grafana/Loki stack can attach to it and scrape this API.

## Environment variables

See [`.env.example`](.env.example) for the full list with defaults.
Key knobs:

| Var          | Required | Default        | Notes |
|--------------|----------|----------------|-------|
| `API_KEY`    | yes      | —              | Shared X-API-Key secret. ≥ 16 chars. |
| `DB_PASSWORD`| yes      | —              | Postgres password. |
| `DB_HOST`    | no       | `ca-db`        | |
| `LOG_LEVEL`  | no       | `INFO`         | DEBUG/INFO/WARNING/ERROR/CRITICAL |
| `ENVIRONMENT`| no       | `production`   | `development` shows /docs and verbose error details. |
| `MAX_CSR_SIZE` | no     | `50000`        | Bytes. Hard upload limit on the /sign endpoint. |

## Migrations

SQL files in [`migrations/`](migrations/), applied in lexical order at
startup. See [`migrations/README.md`](migrations/README.md) for the
add/rollback workflow.

The runner skips already-applied versions, so restarting the API is
idempotent.

## Layout

```
api/
├─ pyproject.toml          # deps + mypy/ruff/pytest config
├─ Dockerfile              # multi-stage; non-root; gunicorn
├─ migrations/             # numbered .sql files + tracker
├─ scripts/                # sign.py / revoke.py (byte-identical to ca/)
├─ src/
│  ├─ main.py              # FastAPI factory + gunicorn entry point
│  ├─ config.py            # pydantic-settings; secrets via SecretStr
│  ├─ logging_config.py    # structlog → JSON to stdout
│  ├─ db.py                # SQLAlchemy engine + migration runner
│  ├─ auth.py              # X-API-Key dependency (compare_digest)
│  ├─ middleware.py        # request_id, structured access log, metrics
│  ├─ models.py            # SQLModel: Certificate, AuditLog
│  ├─ schemas.py           # Pydantic request/response shapes
│  ├─ csr_validator.py     # Pure validation function (testable in isolation)
│  ├─ ca_operations.py     # subprocess wrappers around sign.py / revoke.py
│  ├─ exceptions.py        # Domain exceptions + handlers
│  └─ routes/
│     ├─ certificates.py   # /api/v1/sign, /revoke, /certificates, /certificate/{serial}
│     ├─ stats.py          # /api/v1/stats
│     ├─ health.py         # /health (no auth)
│     └─ metrics.py        # /metrics (no auth, Prometheus text)
└─ tests/
   ├─ conftest.py          # SQLite engine, mocked subprocess, TestClient
   ├─ unit/                # csr_validator, auth, ca_operations
   └─ integration/         # full HTTP path with mocked subprocess
```

## API contract (unchanged from previous Flask version)

| Method | Path                              | Auth | Notes |
|--------|-----------------------------------|------|-------|
| GET    | `/health`                          | no  | Deep health: DB + CA fs + openssl |
| GET    | `/metrics`                         | no  | Prometheus text exposition |
| GET    | `/openapi.json`                    | no  | OpenAPI 3 spec |
| GET    | `/docs`                            | no  | Swagger UI (development only) |
| GET    | `/api/v1/stats`                    | yes | Counts |
| GET    | `/api/v1/certificates?status=&profile=&limit=` | yes | List |
| GET    | `/api/v1/certificate/{serial}`     | yes | Detail incl. PEM |
| POST   | `/api/v1/sign` (multipart)         | yes | `csr` file + `profile` form |
| POST   | `/api/v1/revoke/{serial}`          | yes | Idempotent |

Every protected endpoint requires the header

```
X-API-Key: <secret>
```

A correct key gets a 200/201; missing → 401, wrong → 401.

## Operational notes

- **Logs**: one JSON record per line, written to stdout. Docker
  captures, the external Loki stack ingests. Don't add file logging.
- **Request ID**: every response carries `X-Request-ID`. Clients can
  send their own; otherwise a UUID4 is generated.
- **Rate limiting**: not implemented in this iteration. The API is
  reachable only inside the docker network. When/if exposing it
  externally, add a reverse-proxy rate limiter (nginx / Traefik /
  envoy) — don't bake it into the application.
- **Server header**: stripped before responses leave the app.
- **Resource limits**: 1 vCPU / 512 MiB declared in compose. Tune if
  the load profile changes.
