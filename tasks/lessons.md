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
