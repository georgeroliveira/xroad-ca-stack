# X-Road CA Stack — Architecture

Canonical architecture map. Supersedes the `ARCHITECTURE.md` at the repository
root, which is now a pointer.

Written at commit `645b0f2` on `main`.

---

## Provenance convention

Every claim in this document carries a marker. This is the point of the
document: the reader must be able to tell a map from a guess.

| Marker | Meaning |
|---|---|
| `[V]` | **Verified** — the file was read in this audit and the claim cites what is there |
| `[I]` | **Inferred** — follows from something verified, but was not observed directly |
| `[?]` | **Not verified** — the relevant file was not read, or verification needs a running system |

If a fact you need is `[?]`, you do not know it. Go read the file, and say
that you went to read it.

---

## Coverage

### Files read for this document

**Compose / images**
`docker-compose.yml` · `api/Dockerfile` · `ca/Dockerfile` (FROM/COPY/USER
lines) · `ca/entrypoint.sh` (grep) · `Makefile` (grep) ·
`deploy-xroad-ca-stack.sh` (grep) · `nginx/nginx.conf` · `.env.example`

**API**
`api/src/main.py` (startup path) · `api/src/auth.py` (full) ·
`api/src/config.py` · `api/src/db.py` · `api/src/models.py` ·
`api/src/schemas.py` · `api/src/ca_operations.py` ·
`api/src/routes/certificates.py` · `api/src/routes/stats.py` ·
`api/src/routes/audit.py` · `api/src/routes/metrics.py` ·
`api/src/exceptions.py` · `api/src/csr_validator.py` (key-strength and
required-field constants only) · `api/pyproject.toml`

**PKI**
`ca/scripts/sign.py` · `ca/scripts/revoke.py` · `api/scripts/sign.py` ·
`api/scripts/revoke.py` · `ca/scripts/crl-updater.sh` · `ca/CA/CA.cnf` ·
`ca/init.sh` (grep) · `api/migrations/001_initial.sql` ·
`api/migrations/002_normalize_serial_padding.sql` ·
`api/migrations/003_add_revocation_reason.sql`

**Tests**
`api/tests/conftest.py` (fixtures and strategy) ·
`api/tests/unit/test_sign_script.py` · `api/tests/unit/test_revoke_script.py` ·
`api/tests/integration/test_sign_revoke_flow.py` · `test-api.sh`

**Satellites**
`ocsp/ocsp_server.py` (full) · `tsa/tsa_server.py` (imports only) ·
`acme/acme_server.py` (imports only)

**Frontend**
`frontend/package.json` · `frontend/src/types.ts` · `frontend/src/lib/api.ts` ·
`frontend/src/pages/Certificates.tsx` · `frontend/src/pages/CertificateDetail.tsx` ·
`frontend/src/components/ui.tsx` (partial)

### Files NOT read — anything below about them is `[?]`

- `ocsp/`, `tsa/`, `acme/` beyond imports and the OCSP handler. **Zero test
  coverage, and all three mount `ca-shared`.**
- `frontend/tailwind.config.js`, `frontend/src/index.css` — the design-system
  section is carried over from the old document unverified.
- `api/src/ca_init.py`, `api/src/middleware.py`, `api/src/logging_config.py`,
  `api/src/routes/setup.py`, `api/src/routes/health.py`
- `ops/`, `xroad-ca.sh`, `backup/` beyond its compose definition
- The **live CA at 10.70.4.46**. No claim about the running system's actual
  `index.txt`, volume contents, or issued certificates is verified here.

---

## 1. Topology

`[V]` **10 services** in `docker-compose.yml`, not 11:
`ca-db`, `ca`, `ca-api`, `ocsp`, `tsa`, `acme`, `nginx`, `crl-updater`,
`backup`, `frontend`.

`[V]` Named volumes: `ca-shared`, `ca-db-data`, `ca-logs`.

`[V]` Networks: `ca-network` (bridge) and `monitoring`
(`external: true`). **`monitoring` is attached to `ca-api` only**
(`docker-compose.yml:81`) — Prometheus scrapes `ca-api:8888/metrics` from the
separate monitoring stack.

### `ca-shared` mount matrix

`[V]` Read directly from the compose file. Note two entries the common summary
gets wrong:

| Service | Mount point | Mode | Line |
|---|---|---|---|
| `ca` | `/home/ca/CA` | **rw** | 47 |
| `ca-api` | `/home/ca/CA` | **rw** | 78 |
| `crl-updater` | `/home/ca/CA` | **rw** | 195 |
| `ocsp` | `/home/ca/CA` | ro | 113 |
| `tsa` | `/home/ca/CA` | ro | 131 |
| `acme` | `/home/ca/CA` | ro | 152 |
| `nginx` | `/var/www/html/ca` | ro | 170 |
| `backup` | `/data/ca` | ro | 236 |

`crl-updater` is a **third writer**, not a reader — it regenerates
`crl/ca.crl.pem`. `backup` mounts at `/data/ca`, not `/home/ca/CA`.

### Published host ports

`[V]` Only two services publish ports:

- `nginx` — `8888` (API + OCSP), `8899` (TSA), `8887` (ACME)
- `frontend` — `3001:80`

`[I]` Everything else is reachable only from inside `ca-network`. `ca-db` in
particular publishes nothing.

### `crl-updater`

`[V]` Builds from `./ca` — the same image as the `ca` service — with the
entrypoint overridden to `["/usr/local/bin/crl-updater.sh"]`.

`[V]` `ca/scripts/crl-updater.sh` is a `while true` loop: `openssl ca -gencrl`,
append to a log, `sleep 3600`.

---

## 2. Where the scripts come from

`[V]` `api/Dockerfile:70-72` copies **`api/scripts/sign.py`**,
**`api/scripts/revoke.py`** and `ca/init.sh` into the `ca-api` image at
`/usr/local/bin/`. It does **not** copy from `ca/scripts/`.

`[V]` `ca/Dockerfile:28` copies `scripts/` (i.e. `ca/scripts/`) into
`/usr/local/bin/` of the `ca` image.

`[V]` `api/src/config.py:39-40` defaults `sign_script` and `revoke_script` to
`/usr/local/bin/{sign,revoke}.py`; `api/src/ca_operations.py` runs
`["python3", str(path), ...]` — **inside the `ca-api` container**.

**Signing and revocation therefore execute the `api/scripts/` copies.**
Patching only `ca/scripts/` produces a rebuild that appears to succeed and
changes nothing.

`[V]` The two copies are byte-identical right now:

```
547244d0ea107f9d08964f0a6fe17aa6  ca/scripts/revoke.py, api/scripts/revoke.py
7fb765f60b78059edf86e822520ef21a  ca/scripts/sign.py,   api/scripts/sign.py
```

`[V]` `api/tests/unit/test_sign_script.py:217` and
`test_revoke_script.py:325` assert SHA-256 equality of the two copies, so
divergence fails the suite.

`[V]` No caller of `ca/scripts/sign.py` or `ca/scripts/revoke.py` exists in the
repository. `ca/entrypoint.sh` invokes only `init.sh`; `crl-updater` invokes
only `crl-updater.sh`.

`[I]` The `ca` image's copies are **dead code** — but absence of a caller is
not proof of unreachability. An operator with `docker exec` can run them, and
that is exactly how an unrevocable certificate gets created (§8).

---

## 3. Issuance path

`POST /api/v1/sign` → `api/src/routes/certificates.py:sign_certificate`

`[V]` Guards, in order:

1. **MIME allowlist** — `_ALLOWED_CSR_MIMES`; anything else is 415.
2. **Size** — `settings.max_csr_size`, default 50 000 bytes
   (`config.py:43`); over it is 413. Empty body is 400.
3. **`validate_csr`** — failure is recorded in `audit_log` as
   `csr_validation_failed` and returns 400 **without** bumping the signed
   counter.

`[V]` `api/src/csr_validator.py` requires subject fields **C, O and CN**
(`_REQUIRED` map, lines 18-20) and enforces `MIN_RSA_BITS = 2048`,
`MIN_EC_BITS = 256`.

`[V]` `profile` is the enum `CertificateProfile` — only `auth` and `sign`.

`[I]` The `[ server_cert ]` section of `CA.cnf` (line 141) is therefore
**unreachable through the API**. Nothing in `sign.py` selects it; the
extension name is always `extensions_{profile}`.

`[V]` **For a server-TLS certificate the correct profile is `auth`.** When an
auth CSR carries a SAN, `sign.py:build_auth_san_override` emits an inline
extension section with `extendedKeyUsage = clientAuth, serverAuth`
(`ca/scripts/sign.py:109`).

### Concurrency

`[V]` `ca/scripts/sign.py:41` — `acquire_lock(timeout=30)` is a `mkdir` on
`/home/ca/CA/lock`, retried once a second until the deadline, then `exit(1)`
with "CA database is locked". `release_lock` is an `rmdir` in a `finally`.

`[V]` There is **no stale-lock detection**. A process killed between `mkdir`
and `rmdir` leaves the directory behind, and every later signature and
revocation fails until an operator removes it by hand.

`[V]` `api/Dockerfile:87` runs gunicorn with `--workers 2`.

`[I]` Two worker processes in one container, plus the `ca` and `crl-updater`
containers, all reach the same lock directory on the shared volume — which is
why the lock is a filesystem primitive rather than an in-process one.

---

## 4. Serial numbers

`[V]` OpenSSL writes serials with an **even** number of hex digits: serial 14
is `0E` in `index.txt` and the issued file is `newcerts/0E.pem`.

`[V]` **Current behaviour** — `ca/scripts/sign.py:generate_serial` draws 16
random bytes, clears the top bit, rejects a leading zero octet, and writes the
result to the `serial` file inside the lock before invoking `openssl ca`.
That is ~127 bits.

`[V]` `api/src/ca_operations.py:serial_to_hex` left-pads odd-length output so
the value the API stores matches the filename OpenSSL wrote.

`[V]` **Historical defect (fixed).** `serial_to_hex` was a bare
`format(int, "X")`, producing `E` where OpenSSL wrote `0E`. Every lookup
mapping a stored serial back to a file missed, so `POST /revoke/{serial}`
failed and `GET /certificate/{serial}` returned `certificate: null`. Fixed in
`e3a310e`; rows repaired by `api/migrations/002_normalize_serial_padding.sql`.

`[V]` **`GET /api/v1/certificates` never returns PEM, by design.** The list
handler builds each item with
`CertificateResponse.model_validate(row, from_attributes=True)`
(`routes/certificates.py:334`), and the `Certificate` SQLModel has no
`certificate` column. `certificate: null` in a listing is **not** a symptom of
the serial bug. Only `GET /api/v1/certificate/{serial}` reads
`newcerts/<serial>.pem` off the volume and populates the field.

---

## 5. Migrations

`[V]` `api/src/db.py:24` — `MIGRATIONS_DIR = Path(__file__).resolve().parent.parent / "migrations"`.

`[V]` Discovery is `sorted(MIGRATIONS_DIR.glob("[0-9]*.sql"))`; the applied
version is the file stem, recorded in `schema_migrations` (created on demand).

`[V]` Each migration runs in its own transaction via
`conn.exec_driver_sql(sql)`, followed by the `INSERT` into
`schema_migrations` inside the same transaction. A failure halts the runner
without partially applying.

`[V]` `api/src/main.py:44` — `run_migrations()` runs at startup **only when
`cfg.environment != "test"`**.

`[V]` **Migrations are never exercised by the test suite.**
`api/tests/conftest.py` builds the schema with
`SQLModel.metadata.create_all()` against in-memory SQLite. The
Postgres-flavoured `.sql` files are not executed. Postgres-only SQL fails
first in production.

`[V]` `api/migrations/verify_002.sh` exists to close part of that gap: it runs
the real `002` file inside a throwaway schema in a rolled-back transaction.

`[V]` **`%` is not safe in a migration.** SQLAlchemy 2.0.51's
`Connection.exec_driver_sql` reaches `do_execute(cursor, stmt,
effective_parameters, ...)` with an empty dict, not `do_execute_no_params` —
that branch requires `execution_options={"no_parameters": True}`, which
`db.py` does not pass. psycopg2 then interpolates, and a bare `%` raises. Use
`mod(x, 2)`. Fixed in `645b0f2`.

`[V]` There is **no `down` step**. Rollback means a corrective forward
migration.

---

## 6. Data model

`[V]` `api/src/models.py` and `api/migrations/001_initial.sql` define exactly
two tables: **`certificates`** and **`audit_log`**. **There is no `users`
table.**

`[V]` `certificates.requester_ip` is `VARCHAR(45)` — not Postgres `inet`.
45 characters is the length of a full IPv4-mapped IPv6 literal.

`[V]` Timestamps are naive UTC. `models._utc_now()` returns
`datetime.now(timezone.utc).replace(tzinfo=None)`, and
`ca_operations.to_naive_utc` strips tzinfo from `cryptography`'s aware
datetimes, because the columns are `TIMESTAMP` without time zone.

`[V]` Since `003_add_revocation_reason.sql`, `certificates.reason` holds the
RFC 5280 reason name, and `status` carries a third value `hold`.

---

## 7. Authoritative state

`[V]` `CA.cnf` points `database` at `$dir/index.txt` and `new_certs_dir` at
`$dir/newcerts`, both inside `ca-shared`.

**`index.txt` and `newcerts/` are the source of truth.** The `certificates`
table is a management index over them and can diverge.

`[V]` `CA.cnf:21` sets `unique_subject = no`, so OpenSSL itself will not
refuse a second certificate for the same DN.

`[?]` **The `0D` example.** The claim is that certificate `0D`, DN
`/CN=10.70.4.93` with neither C nor O, exists in the live CA: signed by hand
inside the container, absent from the database, and therefore not revocable
through the API. **Not verified here** — it requires reading `index.txt` on
10.70.4.46, which this audit did not access.

`[I]` The claim is *consistent* with what is verified: `validate_csr` requires
C, O and CN, so such a DN cannot have passed the API; and a manual
`openssl ca` writes `index.txt` without a database row, which is precisely the
divergence described. Confirm with
`docker compose exec -T ca grep -n ' 0D' /home/ca/CA/index.txt` before acting
on it.

---

## 8. Operational invariants

**These cause irreversible loss.**

`[V]` **Never `docker compose down -v`.** It destroys `ca-shared`: the root
private key, `index.txt`, `serial`, and every issued certificate. The volume
is not reconstructible.

`[V]` **Never `make clean`.** `Makefile:45-51` runs `docker-compose down -v`
**and** `rm -rf backups/*` — it destroys the volume and the backups that would
have recovered it, in one target. It prompts y/N; that is the only guard.

`[V]` **Never run `openssl ca` by hand inside a container.** It consumes a
serial and writes `index.txt` with no corresponding database row, producing a
certificate the API cannot revoke.

**Never edit files inside the `ca-shared` volume directly.** `[I]` — the
volume is the transactional state of a CA whose consistency OpenSSL maintains
through the lock protocol in §3.

`[V]` **`deploy-xroad-ca-stack.sh` is not a test vehicle.** It calls
`compose down` (line 359) and rebuilds images with `--no-cache` (line 373);
`NO_CACHE` defaults to `true` (line 46).

`[I]` **Serials are never recycled.** OpenSSL only ever advances the counter,
and the current implementation draws a fresh random value per issuance — every
test signature permanently consumes one.

---

## 9. Deploy

`[V]` `deploy-xroad-ca-stack.sh:20` —
`declare -r PROJECT_DIR="${XROAD_CA_PROJECT_DIR:-$SCRIPT_DIR}"`. The project
directory is wherever the script happens to sit, overridable by environment
variable. **There is no canonical installation path.**

`[V]` **The `Makefile` uses `docker-compose` (v1) throughout** — `up`, `down`,
`build`, `logs`, `clean`, `backup`. `[?]` The target environment is reported to
run Compose v2 (`docker compose`), which would make these targets fail unless a
`docker-compose` shim is installed; not verified from this workstation.

`[V]` **`make backup` is broken.** `Makefile:59` tars `/data/private`,
`/data/certs` and `/data/db` inside the `backup` container, but that service
mounts `ca-shared` at **`/data/ca`** and `.env` at `/data/env`
(`docker-compose.yml:236-238`). None of the three paths exists.

`[V]` History was rewritten at some point. `c80cd5b` removed committed conflict
markers citing `>>>>>>> 83fa505 (ajuste no script de deploy da ca)`; the SHA
`83fa505` no longer exists in this repository, while a commit with the
identical subject exists as `d977a53`.

---

## 10. Backups

`[V]` The `backup` service (`docker-compose.yml:205-245`) loops daily and
writes into `./backups`:

- `pki-<TS>.tar.gz` — a tar of the whole `ca-shared` tree
- `db-<TS>.sql.gz` — `pg_dump` of `ca_db`
- `env-<TS>` — **a copy of `./.env`**, `chmod 600`

Retention is 30 days, enforced with `find -mtime +30 -delete`.

`[V]` `.env` holds `API_KEY` and `DB_PASSWORD` (`.env.example`).

**Treat `./backups` as a secrets directory.** `[I]` A PKI tarball containing
`private/ca.key.pem` and a plaintext copy of the API key and database password
sit side by side there, on the host filesystem, outside the volume.

`[V]` `.gitignore` excludes `backups/` and `.env`.

---

## 11. Fragile parsing in `sign.py`

`[V]` `extract_subject_alt_name` runs `openssl req -in <csr> -text -noout`,
scans for the line containing `Subject Alternative Name`, and returns
**`lines[idx + 1].strip()`** — a single line.

`[V]` The two grammars diverge. `openssl req -text` renders an IP SAN as
`IP Address:10.70.4.93`; `x509v3_config` requires `IP:10.70.4.93`.
`build_auth_san_override` normalizes `"IP Address:"` → `"IP:"` as its first
statement.

`[V]` `DNS:`, `email:` and `URI:` are spelled identically in both renderings,
which is why the defect stayed hidden until an IP SAN was requested.

`[V]` `Registered ID:` (text) vs `RID:` (config) is **not** normalized.

`[?]` **A SAN long enough to wrap would be silently truncated** to its first
line. Not tested — no CSR with a wrapping SAN was exercised.

---

## 12. Open defects

| # | Defect | Evidence |
|---|---|---|
| 1 | Certificate `0D` orphaned — in `index.txt`, absent from the DB, not revocable via API | `[?]` needs the live CA; mechanism is `[I]` |
| 2 | `make backup` targets `/data/private`, `/data/certs`, `/data/db`; the service mounts `/data/ca` | `[V]` `Makefile:59` vs `docker-compose.yml:236` |
| 3 | `Makefile` uses Compose v1 syntax | `[V]` Makefile; `[?]` target env runs v2 |
| 4 | `sign.py`/`revoke.py` duplicated across two images, held in sync only by a test | `[V]` §2 |
| 5 | SAN wrapping onto a second line would be truncated silently | `[?]` §11 |
| 6 | `Registered ID:` → `RID:` not normalized | `[V]` §11 |
| 7 | Lock has no stale-lock detection; a killed process wedges signing until manual `rmdir` | `[V]` §3 |
| 8 | Migrations never exercised by the suite | `[V]` §5 |
| 9 | `[ server_cert ]` in `CA.cnf` is unreachable | `[I]` §3 |
| 10 | `autoindex on` for `/crl/` and `/certs/` lists the directory to anonymous callers | `[V]` `nginx/nginx.conf:94,104` |
| 11 | `backup` writes plaintext `.env` next to the PKI tarball | `[V]` §10 |
| 12 | `frontend` healthcheck probes its own nginx root, so it passes while the API is unreachable | `[V]` compose: `wget --spider http://localhost:80/` |
| 13 | `.env` values containing spaces are unquoted in `.env.example` | `[?]` not re-verified in this pass |
| 14 | Empty SUBJECT on the detail screen is a rendering issue — the API returns `subject_dn` populated | `[?]` backend `[V]`, frontend rendering not traced |

### Claims that are no longer true

- **"7300 days hardcoded"** — `[V]` **fixed.** `sign.py:206` now passes
  `-days str(validity_days())`, read from `CERT_VALIDITY_DAYS` (default 1095).
- **"`serial_to_hex` has no padding"** — `[V]` **fixed** in `e3a310e`, rows
  migrated by `002`.

---

## 13. Errors in the superseded root document

`[V]` Read from the old `ARCHITECTURE.md` (419 lines) before replacement.

| Old claim | Line | Reality |
|---|---|---|
| "**Framework**: Flask + Gunicorn" for the API | 48 | `[V]` FastAPI — `api/pyproject.toml`, `api/src/main.py` |
| "Flask wrapper around `openssl ocsp`" | 80 | `[V]` **correct** — `ocsp/ocsp_server.py` imports Flask |
| "Flask wrapper around `openssl ts`" | 100 | `[V]` **correct** — `tsa/tsa_server.py` imports Flask |
| `requester_ip (inet)` | 167 | `[V]` `VARCHAR(45)` |
| **`users`** table | 179 | `[V]` does not exist |
| Backup paths `/data/private`, `/data/certs`, `/data/db` | 209-211 | `[V]` the service mounts `/data/ca` and `/data/env` |
| Signing flow "Check DB for duplicates" | 238 | `[V]` no such step; `CA.cnf:21` sets `unique_subject = no` |
| OCSP ~1000 req/s, TSA ~500 req/s, API ~5000 req/s | 361-366 | `[?]` no benchmark in the repository |
| Ubuntu 22.04 base for `ca` | — | `[V]` `ca/Dockerfile:1` — correct |
| RSA 4096 CA/OCSP/TSA keys | — | `[V]` `ca/init.sh:43,53,67` — correct |

The "Flask" error is narrower than it looks: the old document was right about
the satellites and wrong only about the management API. Correcting it to
"everything is FastAPI" would introduce a new error.

---

## 14. Frontend design system

`[?]` **Carried over from the superseded document without verification.**
`frontend/tailwind.config.js` and `frontend/src/index.css` were not read.

Stack: React 18 + Vite 5 + Tailwind CSS 3 + React Router + TanStack Query.
Visual direction inspired by Cruip Mosaic (structure/density) with
Vercel/Geist and Linear discipline, adapted locally (no Next.js, no
Tailwind 4, no Cruip branding).

Semantic colour model (functional use only):

- Water (blue) — identity, X-Road, focus, links, info
- Wood (green) — healthy / valid / success
- Fire (red) — revoked / danger / destructive
- Earth (amber) — warnings, development environment
- Metal (zinc/grey) — shell surfaces, cards, borders, PKI chrome (~75% of UI)

Tokens in `frontend/tailwind.config.js` and `frontend/src/index.css`
(`text-primary|muted|…`, `surface-*`, `border-*`, `action-*`, `status-*`, nav
washes). Shared primitives: `PageHeader`, `EmptyState`, `FormField`,
`IconContainer`, `ui.tsx`.

`[V]` One addition since: `hold` renders as an amber "Suspenso" badge
(`components/ui.tsx`), deliberately not red, because a hold is reversible.

---

## 15. Next audit steps, by priority

1. **`ocsp/`, `tsa/`, `acme/`** — zero test coverage, and all three mount
   `ca-shared`. `ocsp_server.py` shells out to `openssl ocsp` with
   request bytes taken straight from the HTTP body; the other two were not
   read at all. Highest unexamined surface in the stack.
2. **`api/src/auth.py`** — `[V]` the only thing between the network and
   `POST /sign`. A single shared secret, compared with
   `secrets.compare_digest`, no rate limiting, no lockout, no key rotation
   path. Verified as correct for what it does; the question is whether what it
   does is enough.
3. **`api/src/middleware.py`** — the body-size limit that protects the signing
   path. Not read.
4. **`api/src/ca_init.py` and `routes/setup.py`** — the unauthenticated
   bootstrap path (`POST /api/v1/setup/initialize` is `noAuth` in the frontend
   client). Not read. Whatever gates re-initialisation of a live CA lives here.
5. **The live CA at 10.70.4.46** — reconcile `index.txt` against the
   `certificates` table and settle defect #1.
