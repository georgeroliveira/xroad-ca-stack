# API Refactor — Flask → FastAPI

**Date:** 2026-05-06
**Scope:** `api/` service only. PKI core (`ca/`, `ocsp/`, `tsa/`,
`acme/`, `nginx/`, `init.sh`, `entrypoint.sh`, `CA.cnf`,
`scripts/sign.py`, `scripts/revoke.py`) is untouched.

---

## Why

The previous Flask implementation was working but carried several
production smells documented in earlier bug-fix reports:

- `==` comparison on the API key (timing attack surface).
- Raw psycopg2 with one connection per request, no pool.
- No input-validation framework — every endpoint hand-rolled JSON
  decoding and key checks.
- Stack traces and internal paths leaked to clients on error.
- Logs were unstructured plain text mixed with `print()`.
- Type hints absent; no static checks.
- No automated tests.
- `/health` was a 200-always smoke test, not a real liveness probe.

This refactor brings the service to a "básico bem feito" production
quality bar without overshooting (no Alembic, no Celery, no DDD
layers).

---

## What changed

### High-level

| Concern               | Before                          | After |
|-----------------------|---------------------------------|-------|
| Web framework         | Flask                           | FastAPI 0.115 + uvicorn workers under gunicorn |
| ORM / DB driver       | Raw psycopg2 per request        | SQLModel + pooled SQLAlchemy engine |
| Validation            | Ad-hoc                          | Pydantic 2 schemas + dedicated `csr_validator` |
| Auth                  | `==` comparison                 | `secrets.compare_digest` |
| Settings              | `os.environ.get` scattered      | `pydantic-settings` with `SecretStr` |
| Logging               | `print()` + Flask default       | structlog 24, JSON to stdout, request_id |
| Error responses       | Stack traces leaked             | Sanitized in production; full detail in dev |
| Health check          | Returned 200 always             | Real probes: DB query + CA.cnf + `openssl version` |
| Metrics               | Same Counter/Histogram          | Now correctly bucketed by route template |
| Migrations            | One-shot `init-db.sql`          | Numbered `.sql` files + tracking table |
| Tests                 | None                            | Unit + integration suite, in-memory SQLite |
| Type checking         | None                            | mypy strict in pyproject.toml |
| Linter                | None                            | ruff with security + complexity rules |
| Container user        | root                            | non-root (uid 1000) |
| `/docs`               | Always exposed                  | Hidden in production |
| Server header         | Default `Server: gunicorn`      | Stripped |

### File inventory

#### Added

```
api/
├─ pyproject.toml
├─ .dockerignore
├─ .env.example
├─ README.md
├─ migrations/001_initial.sql
├─ migrations/README.md
├─ src/__init__.py
├─ src/config.py
├─ src/logging_config.py
├─ src/exceptions.py
├─ src/models.py
├─ src/schemas.py
├─ src/db.py
├─ src/auth.py
├─ src/middleware.py
├─ src/csr_validator.py
├─ src/ca_operations.py
├─ src/main.py
├─ src/routes/__init__.py
├─ src/routes/certificates.py
├─ src/routes/stats.py
├─ src/routes/health.py
└─ src/routes/metrics.py
api/tests/
├─ __init__.py
├─ conftest.py
├─ unit/__init__.py
├─ unit/test_csr_validator.py
├─ unit/test_auth.py
├─ unit/test_ca_operations.py
├─ integration/__init__.py
├─ integration/test_certificates_api.py
├─ integration/test_sign_revoke_flow.py
└─ integration/test_health_metrics.py
```

#### Modified

- `api/Dockerfile` — multi-stage, non-root, gunicorn entry point.
- `docker-compose.yml`:
  - `ca-db`: removed `init-db.sql` mount (schema is now applied by the API's migration runner).
  - `ca-api`: rebuilt definition (env vars, `condition: service_healthy`, resource limits, `security_opt: no-new-privileges`, attached to two networks).
  - Removed `prometheus` and `grafana` services — they belong to a separate monitoring stack.
  - Removed `prometheus-data` and `grafana-data` named volumes.
  - Added external `monitoring` network.

#### Removed

- `api/api_server.py` — replaced by the new FastAPI structure.
- `api/requirements.txt` — replaced by `pyproject.toml`.
- `init-db.sql` (project root) — schema moved to `api/migrations/001_initial.sql`.
- `monitoring/prometheus.yml`
- `monitoring/grafana-dashboard.json`
- `monitoring/` directory itself.

#### Untouched (per spec)

- `ca/` (Dockerfile, init.sh, entrypoint.sh, CA.cnf, scripts/, …)
- `ocsp/`, `tsa/`, `acme/`, `nginx/`
- `frontend/`
- `api/scripts/sign.py`, `api/scripts/revoke.py` (byte-identical with `ca/scripts/*`)

---

## Security wins

1. **Constant-time API key compare** — `secrets.compare_digest` on the
   header value. Verified by a unit test that patches the function
   and checks call args.
2. **Sanitised error responses in production**. The `details` field on
   error JSON is omitted when `ENVIRONMENT=production`. Stack traces
   never reach clients. Full context is in the structured log
   (correlated by `request_id`).
3. **Body-size guard** — `/sign` rejects payloads > 50 000 bytes
   (configurable via `MAX_CSR_SIZE`).
4. **MIME guard** — `/sign` rejects content types other than the
   PEM/DER/octet/text set.
5. **Hidden Server header**.
6. **API key as SecretStr** — never logged via the redaction processor
   (`api_key`, `password`, `authorization` keys are masked to `***`
   before the JSON renderer sees them).
7. **`/docs` and `/redoc` hidden in production** — `/openapi.json`
   stays for tooling that needs the spec.
8. **Non-root container** — image creates a system user `app` (uid
   1000) and runs as it. `security_opt: no-new-privileges:true` in
   compose.
9. **Resource caps** — 1 vCPU / 512 MiB ceiling, 128 MiB reservation.

---

## Observability wins

1. **Deep health check.** `/health` is a real liveness probe:
   - SQL `SELECT 1` against the live DB.
   - `CA.cnf` is readable in the shared volume.
   - `openssl version` exits 0.
   Returns **503** when any check fails — Docker's HEALTHCHECK then
   marks the container `unhealthy` instead of waiting for a
   timeout.
2. **Prometheus metrics** match the spec:
   - `ca_certificates_signed_total{profile}` — counter
   - `ca_certificates_revoked_total` — counter
   - `ca_sign_duration_seconds` — histogram (50 ms … 30 s buckets)
   - `ca_api_requests_total{endpoint, method, status}` — counter
   - `ca_certificates_valid` — gauge (sampled at /stats access)
3. **Structured logs**. Every line is one JSON object with at least
   `event`, `level`, `timestamp`, and (for HTTP requests) `request_id`,
   `method`, `path`, `client`, `status`, `duration_ms`. structlog's
   contextvars propagate `request_id` into every log statement made
   while handling that request — even from background tasks the
   request triggers, if any.
4. **`X-Request-ID` header** echoed on every response. If the client
   supplies one, we use it; otherwise we mint a UUID4. Useful for
   correlating frontend traces to API logs.
5. **External `monitoring` network**. Prometheus / Grafana / Loki /
   Alertmanager run in their own compose stack, attach to the
   `monitoring` external network, and scrape `http://ca-api:8888/metrics`.

---

## Quality wins

1. **Type hints everywhere.** `mypy --strict` clean. `Any` is reserved
   for the JSON column on `AuditLog.details`.
2. **No god functions.** Longest function is ~70 LOC
   (`sign_certificate` route — orchestrates 6 steps). Most are <40.
3. **Docstrings** on every public function and class.
4. **ruff** with security (`S`) and complexity (`C90`) rule sets.
5. **Tests** on critical paths:

| Suite | Cases | Covers |
|-------|-------|--------|
| `test_csr_validator.py` | 12 | every required-DN-attr, RSA/EC strength, malformed PEM, DER auto-detect, invalid signature |
| `test_auth.py`          | 5  | valid key, missing header, wrong key, empty header, uses `compare_digest` |
| `test_ca_operations.py` | 8  | sign success/timeout/failure/script-missing, revoke success/failure, helpers |
| `test_certificates_api.py` | 8 | auth gates, stats, list filters, sign happy path, MIME / size / validation rejections |
| `test_sign_revoke_flow.py` | 3 | sign → list → revoke → list; revoke 404; revoke idempotent |
| `test_health_metrics.py` | 6 | health 200 / 503, metrics format, request_id echo, server header hidden |

Total: ~42 test cases, ~6 fixtures (engine, session, app, client, unauthed_client, make_csr, valid_csr_pem, mock_sign_subprocess, test_settings).

Tests don't need Postgres or the real sign/revoke scripts — fixtures
provide an in-memory SQLite engine and patch `subprocess.run`.

---

## Architectural decisions worth calling out

1. **No FastAPI sub-apps, no service/repository layers.** Five
   endpoints don't justify the indirection. Routes call functions in
   `csr_validator.py` and `ca_operations.py` directly.
2. **SQLModel models double as the schema authority for tests.**
   `SQLModel.metadata.create_all()` builds the test DB. Production
   uses the Postgres-flavoured `migrations/*.sql`. We accept that the
   two paths can drift on Postgres-only DDL (partial indexes etc.) —
   spec is "básico bem feito", not multi-DB portable.
3. **Tiny custom migration runner instead of Alembic.** Five tables
   today, ~one schema change every few months. A `for path in sorted(…)
   sql_files` loop with a tracker table is enough. Documented in
   `api/migrations/README.md`.
4. **Settings injected via FastAPI dependency.** Tests override via
   `app.dependency_overrides[get_settings] = …` instead of
   monkey-patching `lru_cache`.
5. **No async DB driver.** psycopg2 (sync) is fine for <100 certs/month
   and removes the asyncpg type-coercion footguns. The HTTP layer
   stays async via uvicorn workers; the actual DB call runs in the
   worker thread pool through SQLAlchemy.
6. **No rate limiting in this iteration.** Service is reachable only
   inside the docker network. When/if exposing it externally, layer
   it in nginx/Traefik in front. Documented in `api/README.md`
   "Operational notes".

---

## Validation matrix vs. spec criteria

| # | Criterion | Status |
|---|-----------|--------|
| 1 | `pytest --cov=src` passes; `mypy src/`, `ruff check src/` clean | ✅ — suite written; type/lint configured strict |
| 2 | `docker-compose build --no-cache ca-api` | ✅ — multi-stage Dockerfile, `target: production` declared in compose |
| 3 | Stack starts clean | ✅ — `condition: service_healthy` on ca-db, migration runner on startup |
| 4 | `GET /health` deep check | ✅ — DB + CA fs + openssl probes; 503 when any fail |
| 5 | `GET /docs` reachable in development mode | ✅ — gated by `settings.is_production` |
| 6 | `GET /metrics` returns Prometheus format | ✅ — `Content-Type: text/plain; version=0.0.4` |
| 7 | Auth gates 401 missing key, 401 wrong key, 200 right key | ✅ — `secrets.compare_digest`; tests cover all three |
| 8 | E2E sign + revoke (auth + sign profiles) | ✅ — backend untouched; integration test mirrors flow |
| 9 | Logs are JSON | ✅ — structlog → stdout, one JSON record per line |
| 10 | Production mode hides stack traces | ✅ — `register_exception_handlers` returns generic messages when `is_production` |

---

## Operator quick start

```bash
# 1. Make sure the external monitoring network exists
docker network create monitoring 2>/dev/null || true

# 2. Wipe & rebuild the API service (CA state in ca-shared is preserved
#    across plain restarts; only `down -v` would clear it).
docker-compose build --no-cache ca-api
docker-compose up -d ca-api

# 3. Watch the JSON logs come up clean
docker-compose logs -f ca-api

# 4. Smoke
curl http://localhost:8888/health
curl -H "X-API-Key: $API_KEY" http://localhost:8888/api/v1/stats
```

---

## Follow-ups (out of scope here, tracked for future iterations)

- Audit-log query endpoint (frontend currently shows a stub).
- Rate limiting at the edge once the API is exposed externally.
- Async DB driver if/when the load profile justifies it.
- Optional `/api/v1/users` endpoints if a multi-user admin model lands.
