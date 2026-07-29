# Lessons Learned

Operational lessons accumulated while iterating on the X-Road CA Docker stack. Read top-down before starting a new task in this repo.

---

## NEW LESSON: Audit page 404 after frontend-only rebuild

**Trigger:** UI showed toast "Not Found" on Registro de auditoria while HealthIndicator said "API saudável"
**Root cause:** `/health` exists on older ca-api images, but `GET /api/v1/audit-log` was added later. Rebuilding only `frontend` leaves a stale API that returns FastAPI `{"error":"Not Found"}`.
**Fix:** Rebuild/recreate `ca-api` after pull; frontend maps 404/Not Found to contextual PT-BR and stops toasting the raw English string.
**Rule:** ALWAYS rebuild `ca-api` when deploying features that depend on new API routes. NEVER assume a healthy `/health` means every `/api/v1/*` route is present. NEVER surface raw English FastAPI "Not Found" in operator UI — map to contextual PT-BR.
**Files:** `api/src/routes/audit.py`, `frontend/src/lib/api.ts` (`auditApiErrorMessage`), `frontend/src/pages/AuditLog.tsx`

---

## NEW LESSON: TypeScript project references require composite + emit

**Trigger:** docker-compose build failed at frontend with TS6306 / TS6310
**Root cause:** tsconfig.node.json was missing `composite: true` and/or had `noEmit: true`. `tsc -b` requires every referenced project to be composite-emitting.
**Fix:** Set `composite: true` in tsconfig.node.json's compilerOptions, remove `noEmit: true` if present.
**Rule:** ALWAYS set `composite: true` on any tsconfig referenced via `references` in another tsconfig. NEVER set `noEmit: true` on a referenced project.
**Files:** frontend/tsconfig.node.json

---

## NEW LESSON: Cleanup verification after refactor

**Trigger:** `init-db.sql` and `monitoring/` shown as directories on operator's disk despite refactor report claiming deletion.
**Root cause:** `rm -rf` on directories that the OS / cloud-sync tool treated unusually, or partial cleanup that left empty directory shells.
**Fix:** Always re-verify with `ls -la` after deletion claims. Don't just trust "deleted" — check.
**Rule:** ALWAYS re-list the project root after any cleanup operation. NEVER assume deletion succeeded based on a single `rm` exit code.
**Files:** project root

---

## NEW LESSON: TS 5.7+ Uint8Array vs BlobPart

**Trigger:** TS2322: Type 'Uint8Array<ArrayBufferLike>' is not assignable to type 'BlobPart'
**Root cause:** TS 5.7+ types Uint8Array as Uint8Array<ArrayBufferLike>; ArrayBufferLike includes SharedArrayBuffer; BlobPart only accepts ArrayBuffer-backed views.
**Fix:** Pass strings directly to Blob when source is text (preferred); otherwise use Uint8Array<ArrayBuffer> annotation or `bytes.buffer as ArrayBuffer`.
**Rule:** NEVER pass raw `Uint8Array` to `new Blob([...])` without one of: (1) source is text — use string directly; (2) explicit `Uint8Array<ArrayBuffer>` type; (3) `as ArrayBuffer` on the underlying buffer.
**Files:** frontend/src/lib/utils.ts (and audit all `new Blob` callsites)

---

## NEW LESSON: Starlette MutableHeaders is not a dict

**Trigger:** AttributeError: 'MutableHeaders' object has no attribute 'pop'
**Root cause:** Starlette's MutableHeaders supports __getitem__/__setitem__/__delitem__/__contains__/append/update but NOT .pop() or other dict-only methods.
**Fix:** Use `if "key" in headers: del headers["key"]` instead of `.pop("key", None)`.
**Rule:** NEVER call dict-only methods (.pop, .popitem, .setdefault) on Starlette MutableHeaders. Use the supported in/del pattern.
**Files:** api/src/middleware.py

---

## NEW LESSON: Keep audit evidence scoped to the selected repository

**Trigger:** User clarified that the disputed audit findings came from `C:\Projetos\trust-evidence-stack`, while the active task and validation were running against `C:\Projetos\xroad-ca-stack`.
**Root cause:** Findings that were absent from the active repository were labelled as generally false instead of being classified as not applicable to the selected target. The two repositories share ancestry but have diverged: `xroad-ca-stack` uses FastAPI, while `trust-evidence-stack` migrated relevant services to Go.
**Fix:** Treat `C:\Projetos\xroad-ca-stack` as the formal target of this task and qualify cross-repository statements by repository. Require an explicit target switch before validating or prescribing changes in `trust-evidence-stack`.
**Rule:** ALWAYS state the repository target before an audit and attach every finding to that repository. NEVER convert "not present in the active repository" into "false in another repository" without inspecting that repository.
**Files:** `tasks/lessons.md`; audit responses concerning `xroad-ca-stack` and `trust-evidence-stack`

---

## NEW LESSON: Never infer a file's origin from its destination path in a container

**Trigger:** Task briefing stated "ca-api builds from ca/scripts/sign.py, therefore ca-api is the rebuild target", based on having verified that `/usr/local/bin/sign.py` was identical in both the `ca` and `ca-api` containers. Pre-flight showed `api/Dockerfile:70` copies `api/scripts/sign.py` instead. Patching only `ca/scripts/sign.py` would have rebuilt `ca-api` with an unfixed script and failed the empirical gate.
**Root cause:** `sign.py` exists twice in the repo as byte-identical files feeding two different images, both landing at the same destination path `/usr/local/bin/sign.py`. Observing that the destination is identical across containers is consistent with **two** different hypotheses — a single shared source, or duplicated byte-identical sources. The observation does not discriminate between them, so it cannot support a conclusion about origin.
**Fix:** Read the `COPY` directives in the Dockerfile that builds the target image before choosing where to patch. Applied the fix to both `api/scripts/sign.py` and `ca/scripts/sign.py`, preserving the byte-identity invariant, and added a digest assertion in `api/tests/unit/test_sign_script.py` so future divergence fails the suite.
**Rule:** NEVER infer the origin of a file from its destination path in a container. `find / -name X` showing an identical path in two containers is consistent with both a single source and byte-identical duplicated sources. ALWAYS confirm which `COPY` in the Dockerfile feeds the destination before deciding where to apply a patch.
**Files:** `api/Dockerfile:70` → `api/scripts/sign.py` (the copy `ca-api` executes, via `api/src/ca_operations.py`); `ca/Dockerfile:28` → `ca/scripts/sign.py` (separate source); guard in `api/tests/unit/test_sign_script.py`

---

## NEW LESSON: OpenSSL's textual output is not OpenSSL config syntax

**Trigger:** CA could not issue any certificate with an IP SAN; `openssl ca` aborted while loading the extension section. Blocked the Central Server TLS certificate (10.70.4.93), whose anchor references the host by literal IP.
**Root cause:** `extract_subject_alt_name()` reads the human-readable output of `openssl req -text` and `build_auth_san_override()` interpolates that string verbatim into the `subjectAltName =` directive of the `-extfile`. The two grammars diverge: `openssl req -text` prints `IP Address:10.70.4.93`, while `x509v3_config` requires `IP:10.70.4.93`. DNS SANs hid the defect for months because `DNS:` is spelled identically in both renderings.
**Fix:** Normalize `"IP Address:"` → `"IP:"` as the first statement of `build_auth_san_override()`, in both copies of the script.
**Rule:** NEVER copy OpenSSL textual output directly into an OpenSSL configuration file — the two grammars diverge (`IP Address:` vs `IP:`). ALWAYS normalize at the boundary between a human-readable renderer and a machine parser, and test the normalization against a case where the two spellings differ (an IP SAN, not a DNS SAN).
**Files:** `ca/scripts/sign.py:build_auth_san_override`, `api/scripts/sign.py:build_auth_san_override`; regression tests in `api/tests/unit/test_sign_script.py`

---

## NEW LESSON: `openssl x509 -ext` takes one comma-separated list, not repeated flags

**Trigger:** A verification command written as `openssl x509 -in cert.pem -noout -ext subjectAltName -ext extendedKeyUsage` reported only the EKU. The SAN was present in the certificate; the gate simply never looked at it.
**Root cause:** `-ext` is a single-valued option. A second `-ext` overwrites the first silently — no warning, exit status 0. The command therefore *passes* while checking half of what it claims to check, which is worse than not checking: it manufactures confidence.
**Fix:** Pass one list: `openssl x509 -in cert.pem -noout -ext subjectAltName,extendedKeyUsage`.
**Rule:** ALWAYS pass `-ext` a single comma-separated list. NEVER trust a verification command before satisfying yourself it can actually fail — state what its failure looks like, and if you cannot, it is not a gate.
**Files:** verification steps in `BUGFIX_REPORT.md`; gate discipline in `.claude/skills/architecture-first/SKILL.md` §9

---

## NEW LESSON: Never overwrite a file without reading its current content first

**Trigger:** `api/migrations/002_normalize_serial_padding.sql` was found modified in the working tree, reverting `mod(length(serial), 2)` back to `length(serial) % 2` and dropping the hexadecimal guard and the UNIQUE-collision guard. The `mod()` form had been committed in `645b0f2` precisely because psycopg2 interprets `%` as a parameter placeholder. A tool had written the file from a stale draft without reading what was there.
**Root cause:** A blind write is not additive — it is a full replacement whose diff against HEAD is invisible to the writer. Nothing in the write path knows that the destination already contains a newer fix, so a correction that is already committed and pushed can be silently undone. Here the reverted file would have failed on the next `ca-api` startup, and migrations are not exercised by the test suite, so no gate would have caught it before production.
**Fix:** Discarded the overwrite with `git checkout -- api/migrations/002_normalize_serial_padding.sql`. The independent check that settled which version was correct: SQLAlchemy 2.0.51's `exec_driver_sql` reaches `do_execute(cursor, stmt, {}, ...)`, not `do_execute_no_params()` — that branch requires `execution_options={"no_parameters": True}`, which `api/src/db.py` does not pass — so psycopg2 does interpolate and a bare `%` raises.
**Rule:** ALWAYS read a file's current content and check `git status` before writing over it. NEVER reconstruct a file from an earlier draft held in context — the file on disk may be newer than your memory of it. Prefer a targeted edit over a full rewrite whenever the change is local.
**Files:** `api/migrations/002_normalize_serial_padding.sql`; `api/src/db.py::run_migrations`; pre-flight discipline in `.claude/skills/architecture-first/SKILL.md` §4

## CHANGELOG

- 2026-07-24: Added repository-scope lesson after cross-repository audit findings were misclassified.
- 2026-07-26: Added file-origin lesson after a briefing misidentified which `sign.py` feeds the `ca-api` image; added OpenSSL grammar lesson after IP SAN issuance was found broken.
- 2026-07-29: Added `openssl x509 -ext` lesson after a verification gate was found to check half of what it claimed; added blind-overwrite lesson after migration 002 had its `mod()` fix reverted by a write that did not read the file first.
