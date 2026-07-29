# Bug Fix Log

## 2026-05-06 — `validate_csr` used wrong NameOID attribute names

### Bug

`POST /api/v1/sign` rejected every well-formed CSR with:

```json
{"error":"CSR validation failed: type object 'NameOID' has no attribute 'C'"}
```

### Root cause

In `api/api_server.py`, the `validate_csr()` function looked up DN
attributes via `getattr(x509.oid.NameOID, attr)` where `attr` was the
short form (`C`, `O`, `CN`). The `cryptography` library exposes
NameOIDs by their full RFC 5280 names — there is no `NameOID.C`,
only `NameOID.COUNTRY_NAME`. Every iteration raised
`AttributeError`, which the outer `try/except` caught and returned
as a CSR-validation failure to the caller.

### Fix

Replaced the broken `getattr` lookup with an explicit short-name →
NameOID mapping. The error message keeps the short form because
that is what users type in `openssl req -subj "/C=BR/O=…/CN=…"`.

```python
REQUIRED_DN_ATTRS = {
    'C': x509.NameOID.COUNTRY_NAME,
    'O': x509.NameOID.ORGANIZATION_NAME,
    'CN': x509.NameOID.COMMON_NAME,
}
subject = csr.subject
for attr_name, oid in REQUIRED_DN_ATTRS.items():
    if not subject.get_attributes_for_oid(oid):
        return False, f"Missing required DN attribute: {attr_name}"
```

### Files & lines changed

| File | Lines | Change |
|---|---|---|
| `api/api_server.py` | 82–95 (was 83–88) | Replaced `getattr(NameOID, attr.replace('_', ''))` with explicit `REQUIRED_DN_ATTRS` dict. Other validation logic (key size, signature) untouched. |

No imports added: `x509` is already imported at line 14
(`from cryptography import x509`).

### Operator validation

```bash
docker-compose build --no-cache ca-api
docker-compose up -d ca-api
docker-compose logs ca-api | tail -20    # no Python import errors

# Successful sign of a complete CSR:
curl -s -X POST \
  -H "X-API-Key: YOUR-API-KEY-HERE" \
  -F "csr=@/tmp/test.csr" \
  -F "profile=auth" \
  http://ca-api:8888/api/v1/sign
# expect: {"serial": "...", "certificate": "-----BEGIN CERTIFICATE-----..."}

# Negative test — CSR with no Country attribute:
openssl req -new -newkey rsa:2048 -nodes \
  -keyout /tmp/no_c.key -out /tmp/no_c.csr \
  -subj "/O=Test Org/CN=test.xroad.local"
curl -s -X POST \
  -H "X-API-Key: YOUR-API-KEY-HERE" \
  -F "csr=@/tmp/no_c.csr" \
  -F "profile=auth" \
  http://ca-api:8888/api/v1/sign
# expect: {"error": "CSR validation failed: Missing required DN attribute: C"}
```

---

## 2026-05-06 — API container could not invoke `sign.py` / `revoke.py`

### Bug

After the `NameOID` fix, signing failed at the subprocess step:

```json
{"error":"Certificate signing failed",
 "details":"python3: can't open file '/home/ca/CA/scripts/sign.py': [Errno 2] No such file or directory\n"}
```

### Root cause — actually two stacked problems

1. **Path doesn't exist.** `api_server.py` tried to run
   `/home/ca/CA/scripts/sign.py`. That path doesn't exist in either
   container. The `ca` image installs scripts into `/usr/local/bin/`
   (per `ca/Dockerfile` line 23). The `api` image had no scripts at all.
2. **Even with the right path, the API container had insufficient
   volume access.** `sign.py` runs `openssl ca -config CA.cnf` with
   `cwd=/home/ca/CA`. That command needs RW access to `index.txt`,
   `serial`, `newcerts/`, `csr/`, plus a writable `lock/` directory,
   plus *read* access to `CA.cnf`, `private/ca.key.pem`,
   `certs/ca.cert.pem`. The previous `ca-api` mounts were only
   `ca-private:ro` + `ca-certs:ro` + `ca-logs`. There was no way for
   the API to update `index.txt` or write `newcerts/<serial>.pem`.

### Architectural decision

Three options were on the table (per spec):

| Option | Verdict |
|---|---|
| (a) Multi-stage Docker build pulling scripts from the `ca` image | Couples build order to image tags; brittle if `ca` is rebuilt without retagging. Doesn't solve the volume access problem. |
| (b) Copy scripts into `api/scripts/` + add a 2nd shared volume just for `CA.cnf` + `index.txt` + `serial` + `crlnumber` | Splits state across two volumes for files that change atomically together. Adds more mounts. Doesn't solve the existing `ca-api` lacking `newcerts/` / `csr/` / `lock/` write access. |
| (c) **Single `ca-shared` volume containing all of `/home/ca/CA`** | Replaces the four existing volumes (`ca-private`, `ca-certs`, `ca-newcerts`, `ca-crl`) with one. Mount it on every consumer with the appropriate `:ro` flag. |

**Chose (c).** Reasons:

- `openssl ca` needs to read the CA private key, write `index.txt`,
  write `serial`, write `newcerts/<serial>.pem`, and acquire a lock
  in `lock/` — all in one transaction. Splitting these into separate
  volumes per file type is an artificial divide that gains nothing.
- Read-only consumers (OCSP, TSA, ACME, Backup) just mount the same
  volume with `:ro`, so the access model is still "API + CA can
  write; everyone else can only read". No regression.
- Eliminates the long list of overlapping subdirectory mounts under
  `/home/ca/CA/` that complicated the previous compose file.

### Trust-boundary note

The `ca-api` container now has read access to `private/ca.key.pem`.
This is acceptable because:

- This is a Test CA, explicitly documented as "for testing and
  development purposes only" (per `ansible/TESTCA.md`).
- The API is the natural place for signing logic in this stack —
  putting it elsewhere only to keep the key out of the API would
  require a new IPC channel (Unix socket / HTTP between containers /
  named pipe) which the spec explicitly forbids.
- For production deployments the recommendation would be to run
  `openssl ca` in the `ca` container behind a small UNIX-socket
  signing service, with the API as a thin client. That's out of
  scope here.

### Fix

#### 1. `api/scripts/sign.py` (NEW), `api/scripts/revoke.py` (NEW)

Identical copies of `ca/scripts/sign.py` and `ca/scripts/revoke.py`.
Same scripts, same behaviour — they're now baked into the API image
because the API container is the one that actually runs them. The
canonical copies in `ca/scripts/` are kept (the `ca` container still
exposes them under `/usr/local/bin/` for ad-hoc admin shells).

#### 2. `api/Dockerfile`

Added between the existing `COPY api_server.py .` and the `mkdir`:

```dockerfile
COPY scripts/ /usr/local/bin/
RUN chmod +x /usr/local/bin/*.py
```

#### 3. `api/api_server.py`

Two subprocess paths updated:

- Line 140: `'/home/ca/CA/scripts/sign.py'` → `'/usr/local/bin/sign.py'`
- Line 214: `'/home/ca/CA/scripts/revoke.py'` → `'/usr/local/bin/revoke.py'`

Nothing else in the file touched.

#### 4. `docker-compose.yml`

Volume layout collapsed:

| Old | New |
|---|---|
| `ca-private`, `ca-certs`, `ca-newcerts`, `ca-crl` (4 named volumes) | `ca-shared` (1 named volume mounted at `/home/ca/CA`) |

Per-service mount changes:

| Service | Old mounts | New mount |
|---|---|---|
| `ca` | `ca-private`, `ca-certs`, `ca-newcerts`, `ca-crl` (RW) | `ca-shared:/home/ca/CA` (RW) |
| `ca-api` | `ca-certs:ro`, `ca-private:ro` | `ca-shared:/home/ca/CA` (RW — needs to write index/serial/newcerts) |
| `ocsp` | `ca-certs:ro`, `ca-private:ro` | `ca-shared:/home/ca/CA:ro` |
| `tsa` | `ca-certs:ro`, `ca-private:ro` | `ca-shared:/home/ca/CA:ro` |
| `acme` | `ca-certs:ro` | `ca-shared:/home/ca/CA:ro` |
| `crl-updater` | `ca-private:ro`, `ca-certs:ro`, `ca-crl` (RW) | `ca-shared:/home/ca/CA` (RW — writes `crl/ca.crl.pem`) |
| `backup` | `ca-private:ro`, `ca-certs:ro`, `ca-db-data:ro` | `ca-shared:/data/ca:ro`, `ca-db-data:/data/db:ro` |

`ca-logs` is untouched — it's a separate concern.
`ca-db-data` is untouched — it's the Postgres volume.

### Files changed

| File | Status | Notes |
|---|---|---|
| `api/scripts/sign.py` | NEW | Copy of `ca/scripts/sign.py`. |
| `api/scripts/revoke.py` | NEW | Copy of `ca/scripts/revoke.py`. |
| `api/Dockerfile` | MODIFIED | Added `COPY scripts/` + `chmod`. |
| `api/api_server.py` | MODIFIED | Two subprocess paths updated. |
| `docker-compose.yml` | MODIFIED | Volume layout collapsed to `ca-shared`. |

### Operator validation

```bash
docker-compose down -v
docker-compose build --no-cache
docker-compose up -d
docker-compose logs ca | grep "CA initialized successfully"
docker-compose ps ca-api    # expect (healthy)

# Generate a CSR and sign it:
docker-compose exec ca bash -c "
  openssl req -new -newkey rsa:2048 -nodes \\
    -keyout /tmp/test.key -out /tmp/test.csr \\
    -subj '/C=BR/O=Test Org/CN=test.xroad.local'
  curl -s -X POST \\
    -H 'X-API-Key: YOUR-API-KEY-HERE' \\
    -F 'csr=@/tmp/test.csr' \\
    -F 'profile=auth' \\
    http://ca-api:8888/api/v1/sign
"
# expect JSON with serial + certificate, no error
```

---

## 2026-05-06 — Auth-with-SAN extfile rejected by `openssl ca`

### Bug

When a CSR carrying a SubjectAltName was submitted to the auth
profile, `openssl ca -extfile <override>` aborted with:

```
Error checking certificate extensions from extfile section extensions_auth
... error:07800066:common libcrypto routines:hexstr2buf_sep:illegal hex digit
... error:11000080:X509 V3 routines:X509V3_EXT_nconf_int:error in extension
section=extensions_auth, name=subjectKeyIdentifier, value=hash, issuer:always
```

OpenSSL was reading the SKI directive's right-hand side as the
literal value `hash, issuer:always`, then trying to interpret
`issuer:always` as a hex string for SKI's hex form (because `hash`
wasn't recognized as a valid keyword in that combined value), and
failing on the `:` character — `hexstr2buf_sep:illegal hex digit`.

### Root cause

The values in `build_auth_san_override()` were carried over verbatim
from the official `[extensions_auth]` block in `CA.cnf`:

```
subjectKeyIdentifier = hash, issuer:always
authorityKeyIdentifier = keyid:always, issuer:always
```

Per `man x509v3_config`:

- `subjectKeyIdentifier` accepts only `hash` or a hex string. The
  `, issuer:always` modifier is **not valid** on SKI.
- `authorityKeyIdentifier` accepts `keyid` (with optional `:always`)
  and/or `issuer` (with optional `:always`). The form
  `keyid:always, issuer:always` *is* valid but is more restrictive
  than `keyid,issuer:always`.

The reason this never tripped in production for the upstream Ansible
role: the official `[extensions_auth]` is consumed by *acme2certifier*
(a Python app that uses pyOpenSSL/cryptography bindings, not the
`openssl` CLI). Those bindings happen to tolerate the bogus SKI
value. When this stack switched to invoking `openssl ca -extfile`
directly, the strict CLI parser rejected it.

The user's bug report framed this as "missing newline" — actually
both lines did terminate with `\n`. The defect was the *value*, not
the layout.

### Fix

Two value substitutions in `ca/scripts/sign.py` lines 87–88:

```diff
         "[ extensions_auth ]\n"
-        "subjectKeyIdentifier = hash, issuer:always\n"
-        "authorityKeyIdentifier = keyid:always, issuer:always\n"
+        "subjectKeyIdentifier = hash\n"
+        "authorityKeyIdentifier = keyid,issuer:always\n"
         "basicConstraints = CA:FALSE\n"
```

`api/scripts/sign.py` was then resynced from `ca/scripts/sign.py` so
both copies remain byte-identical (SHA-256 confirmed
`E545FEE203C8FE9DD813A9277BE402F9F379DD1720E583642FD30FF51DE5BC92`).

The sign-profile branch is unaffected: it never enters
`build_auth_san_override()`. The auth-without-SAN branch is also
unaffected: it uses the `[extensions_auth]` block from `CA.cnf`
(unchanged) and calls `openssl ca -extensions extensions_auth`, not
`-extfile`. *(Note: if the same SKI/AKI strict-parse error ever
surfaces from `CA.cnf` in a future OpenSSL release, the same fix
would need to be applied there too.)*

### Files changed

| File | Lines | Change |
|---|---|---|
| `ca/scripts/sign.py` | 87, 88 | SKI: drop `, issuer:always`. AKI: `keyid:always, issuer:always` → `keyid,issuer:always`. |
| `api/scripts/sign.py` | 87, 88 | Same — synced from `ca/scripts/sign.py`. |

### Resulting extfile

For an auth CSR with SAN
`DNS:test.xroad.local, DNS:test-alt.xroad.local`:

```
[ extensions_auth ]
subjectKeyIdentifier = hash
authorityKeyIdentifier = keyid,issuer:always
basicConstraints = CA:FALSE
keyUsage = critical, digitalSignature, keyEncipherment, dataEncipherment, keyAgreement
extendedKeyUsage = clientAuth, serverAuth
subjectAltName = DNS:test.xroad.local, DNS:test-alt.xroad.local
```

Each directive on its own line, every value valid per
`x509v3_config(5)`.

### Operator validation

```bash
docker-compose build --no-cache ca-api
docker-compose up -d ca-api

# Generate a CSR with SAN and sign it:
docker-compose exec ca bash -c '
cat >/tmp/san.cnf <<EOF
[ req ]
default_bits = 2048
prompt = no
default_md = sha256
distinguished_name = dn
req_extensions = req_ext
[ dn ]
C = BR
O = Test Org
CN = test.xroad.local
[ req_ext ]
subjectAltName = @alt_names
[ alt_names ]
DNS.1 = test.xroad.local
DNS.2 = test-alt.xroad.local
EOF
openssl req -new -newkey rsa:2048 -nodes \
  -keyout /tmp/test.key -out /tmp/test.csr \
  -config /tmp/san.cnf
curl -s -X POST \
  -H "X-API-Key: YOUR-API-KEY-HERE" \
  -F "csr=@/tmp/test.csr" \
  -F "profile=auth" \
  http://ca-api:8888/api/v1/sign | tee /tmp/resp.json
python3 -c "import json,sys; sys.stdout.write(json.load(open(\"/tmp/resp.json\"))[\"certificate\"])" \
  > /tmp/test.crt
openssl x509 -in /tmp/test.crt -noout -text
'

# Expected output excerpts:
#   X509v3 Key Usage: critical
#       Digital Signature, Key Encipherment, Data Encipherment, Key Agreement
#   X509v3 Extended Key Usage:
#       TLS Web Client Authentication, TLS Web Server Authentication
#   X509v3 Subject Alternative Name:
#       DNS:test.xroad.local, DNS:test-alt.xroad.local
#   X509v3 Subject Key Identifier:
#       <40-hex>
#   X509v3 Authority Key Identifier:
#       keyid:<40-hex>
```

---

## 2026-05-06 — Same SKI/AKI value bug also lived in `CA.cnf`

### Bug

Sign-profile signing failed with the identical OpenSSL parse error
the auth-with-SAN path threw before the previous fix:

```
Error checking certificate extension config section extensions_sign
... error:07800066:common libcrypto routines:hexstr2buf_sep:illegal hex digit
... section=extensions_sign, name=subjectKeyIdentifier, value=hash, issuer:always
```

### Why this fired now (correcting an earlier note)

The previous bugfix entry contained this footnote:

> The same `subjectKeyIdentifier = hash, issuer:always` line still
> exists in `ca/CA/CA.cnf` (carried over from the upstream Ansible
> role). It currently does no harm because the auth-without-SAN code
> path uses `-extensions extensions_auth` against `CA.cnf` directly,
> and OpenSSL's behaviour for that case differs from `-extfile`.

That note was wrong. **OpenSSL 3.5.5 (Debian Trixie, used in the
`ca-api` image) parses `-extensions <name>` strictly against the
`.cnf`** — same code path, same strictness as `-extfile`. The reason
the auth profile didn't trip it after the previous fix is incidental:
`sign.py` *always* generates an extfile override for the auth profile,
even when there's no SAN, so the auth path never reads the
`[extensions_auth]` block from `CA.cnf` directly. The sign profile
has no such override and reads `[extensions_sign]` straight, which
is where this bug surfaced.

### Fix

Two value substitutions, applied to *both* `[extensions_sign]` and
`[extensions_auth]` in `ca/CA/CA.cnf`:

```diff
 [ extensions_sign ]
 # Used by ACME and REST API for X-Road signing certificates.
-subjectKeyIdentifier = hash, issuer:always
-authorityKeyIdentifier = keyid:always, issuer:always
+subjectKeyIdentifier = hash
+authorityKeyIdentifier = keyid,issuer:always
 basicConstraints = CA:FALSE
 keyUsage = critical,nonRepudiation

 [ extensions_auth ]
 # Used by ACME and REST API for X-Road authentication certificates.
 # CRITICAL: must include keyEncipherment, dataEncipherment, keyAgreement
 # for X-Road MTLS authentication to work.
-subjectKeyIdentifier = hash, issuer:always
-authorityKeyIdentifier = keyid:always, issuer:always
+subjectKeyIdentifier = hash
+authorityKeyIdentifier = keyid,issuer:always
 basicConstraints = CA:FALSE
 keyUsage = critical, digitalSignature, keyEncipherment, dataEncipherment, keyAgreement
```

Done with `Edit` `replace_all=true` because both pairs were
byte-identical.

### Lines changed

| File | Lines | Change |
|---|---|---|
| `ca/CA/CA.cnf` | 179–180 (`extensions_sign`) | SKI: drop `, issuer:always`. AKI: `keyid:always, issuer:always` → `keyid,issuer:always`. |
| `ca/CA/CA.cnf` | 188–189 (`extensions_auth`) | Same substitutions. |

No other directives touched. Verified by grep that the only remaining
matches for `keyid:always` are:

- `v3_ca` (line 120) — `keyid:always,issuer` (single `:always`,
  no `:always` on `issuer`). Valid per `x509v3_config(5)`.
- `v3_intermediate_ca` (line 127) — same form, valid.
- `crl_ext` (line 153) — `keyid:always` standalone. Valid.

These match the upstream Ansible role and are well-formed; they were
never part of the bug.

### Why this didn't break X-Road compatibility

`man x509v3_config`:

- `subjectKeyIdentifier = hash` — emits the standard SHA-1 of the
  public key. This is what every X-Road profile expects in
  `Subject Key Identifier`.
- `authorityKeyIdentifier = keyid,issuer:always` — embeds the
  issuer's keyid (always) plus the issuer name and serial (also
  always). Identical issued-cert content vs. the buggy form, just
  using legal syntax.

The previously buggy form was rejected by the parser before any cert
was issued, so **no certificate already issued by this CA could have
carried the malformed extension** — there's no migration concern.

### Both auth and sign profiles now use valid OpenSSL syntax

| Profile | Extension source | Resulting SKI value | Resulting AKI value |
|---|---|---|---|
| `auth` (no SAN) | `[extensions_auth]` in `CA.cnf` | `hash` | `keyid,issuer:always` |
| `auth` (with SAN) | inline override from `sign.py:build_auth_san_override()` | `hash` | `keyid,issuer:always` |
| `sign` | `[extensions_sign]` in `CA.cnf` | `hash` | `keyid,issuer:always` |

All three paths now agree.

### Operator validation

```bash
# CA.cnf lives in the ca-shared volume (copied at first init), so the
# old buggy file persists across plain restarts. Wipe with -v:
docker-compose down -v
docker-compose build --no-cache ca ca-api
docker-compose up -d
docker-compose logs ca | grep "CA initialized successfully"

# --- sign profile (the one that was failing) ---
docker-compose exec ca bash -c '
openssl req -new -newkey rsa:2048 -nodes \
  -keyout /tmp/sign.key -out /tmp/sign.csr \
  -subj "/C=BR/O=Test Org/CN=test-sign.xroad.local"
curl -s -X POST \
  -H "X-API-Key: YOUR-API-KEY-HERE" \
  -F "csr=@/tmp/sign.csr" \
  -F "profile=sign" \
  http://ca-api:8888/api/v1/sign | tee /tmp/sign-resp.json
python3 -c "import json,sys; sys.stdout.write(json.load(open(\"/tmp/sign-resp.json\"))[\"certificate\"])" \
  > /tmp/sign.crt
openssl x509 -in /tmp/sign.crt -noout -text
'
# Expected on the sign cert:
#   X509v3 Key Usage: critical
#       Non Repudiation
#   (no Extended Key Usage)
#   X509v3 Subject Key Identifier: <40-hex>
#   X509v3 Authority Key Identifier: keyid:<40-hex>
#   (no Subject Alternative Name)

# --- auth profile (regression test from the previous fix) ---
docker-compose exec ca bash -c '
cat >/tmp/san.cnf <<EOF
[ req ]
default_bits = 2048
prompt = no
default_md = sha256
distinguished_name = dn
req_extensions = req_ext
[ dn ]
C = BR
O = Test Org
CN = test.xroad.local
[ req_ext ]
subjectAltName = @alt_names
[ alt_names ]
DNS.1 = test.xroad.local
DNS.2 = test-alt.xroad.local
EOF
openssl req -new -newkey rsa:2048 -nodes \
  -keyout /tmp/auth.key -out /tmp/auth.csr \
  -config /tmp/san.cnf
curl -s -X POST \
  -H "X-API-Key: YOUR-API-KEY-HERE" \
  -F "csr=@/tmp/auth.csr" \
  -F "profile=auth" \
  http://ca-api:8888/api/v1/sign | tee /tmp/auth-resp.json
python3 -c "import json,sys; sys.stdout.write(json.load(open(\"/tmp/auth-resp.json\"))[\"certificate\"])" \
  > /tmp/auth.crt
openssl x509 -in /tmp/auth.crt -noout -text
'
# Expected on the auth cert:
#   X509v3 Key Usage: critical
#       Digital Signature, Key Encipherment, Data Encipherment, Key Agreement
#   X509v3 Extended Key Usage:
#       TLS Web Client Authentication, TLS Web Server Authentication
#   X509v3 Subject Alternative Name:
#       DNS:test.xroad.local, DNS:test-alt.xroad.local
#   X509v3 Subject Key Identifier: <40-hex>
#   X509v3 Authority Key Identifier: keyid:<40-hex>
```

---

## Fix: Frontend tsconfig.node.json + Stale directory cleanup

### Problem 1 — TypeScript build aborted with TS6306 / TS6310

The frontend image failed mid-build:

```
tsconfig.json(26,18): error TS6306: Referenced project '/app/tsconfig.node.json' must have setting "composite": true.
tsconfig.json(26,18): error TS6310: Referenced project '/app/tsconfig.node.json' may not disable emit.
```

#### Root cause

`frontend/tsconfig.json` declares a project reference at line 26
(`"references": [{ "path": "./tsconfig.node.json" }]`). When invoked
with `tsc -b`, the TypeScript build orchestrator treats every
referenced project as an **incremental, emitting** sub-build. That
mode has two hard requirements on each referenced project:

1. **`composite: true`** must be set. Composite mode tells `tsc` to
   record per-file output dependencies into a `.tsbuildinfo` so the
   referencing project can consume the produced declarations.
   Without it, `tsc -b` aborts with **TS6306**.
2. **`noEmit: true` must NOT be set.** A project reference exists
   precisely so the parent can pick up emitted declarations. Disabling
   emit defeats that contract — **TS6310**.

The root `tsconfig.json` *can* keep `noEmit: true` (and does — it's the
build root, not a reference target), so it was left untouched.

#### Fix

`frontend/tsconfig.node.json`:

```diff
 {
   "compilerOptions": {
+    "composite": true,
     "target": "ES2022",
     "lib": ["ES2023"],
     "module": "ESNext",
     "skipLibCheck": true,
     "moduleResolution": "bundler",
     "allowSyntheticDefaultImports": true,
     "isolatedModules": true,
     "moduleDetection": "force",
-    "noEmit": true,
     "strict": true
   },
   "include": ["vite.config.ts"]
 }
```

Two minimal changes:

- **Added** `"composite": true` (resolves TS6306).
- **Removed** `"noEmit": true` (resolves TS6310).

Strict mode and every other compiler option preserved exactly. The
project reference itself in `tsconfig.json` was kept as-is — the
pattern is correct, only the referenced project's config was wrong.

### Problem 2 — Stale `init-db.sql` and `monitoring/` at project root

#### What was found

The previous session's `Remove-Item` calls (PowerShell, `-Force` /
`-Recurse`) had in fact succeeded. Re-checking now from both shells:

```bash
# bash
$ ls -la init-db.sql monitoring 2>&1
ls: cannot access 'init-db.sql': No such file or directory
ls: cannot access 'monitoring': No such file or directory
```

```powershell
# PowerShell
PS> Test-Path .\init-db.sql ; Test-Path .\monitoring
False
False
```

The operator's `dir` output that flagged them as `d-----` directories
captured a **stale OneDrive-sync view** taken before the delete had
propagated to the local file system. By the time this fix was being
applied, both paths were already gone.

This is therefore "Case A" with no inventory required — there was
nothing left to inspect. No action was taken on either path; both
were already absent.

#### `docker-compose.yml` audit for residual references

```
$ grep -n "init-db\.sql\|monitoring/\|monitoring\." docker-compose.yml
6:  # init-db.sql is intentionally NOT mounted any more.
```

That single match is an explanatory comment, not a path mount. A
broader sweep for "monitoring" only finds:

- Line 71: `- monitoring` — the network attachment for `ca-api`.
- Lines 233-258: comments + the external `monitoring` network
  declaration.

**No leftover volume mount references** to the deleted paths exist.
The compose file is correct as it stands; no changes were required.

### Files touched

| Path | Change |
|---|---|
| `frontend/tsconfig.node.json` | Added `composite: true`; removed `noEmit: true`. |
| `tasks/lessons.md` | Created and seeded with two new lessons. |
| `BUGFIX_REPORT.md` | This entry appended. |

No other files were modified; no files were deleted (both stale paths
were already gone).

---

## Fix: TS2322 Uint8Array<ArrayBufferLike> incompatible with BlobPart

After the `tsconfig.node.json` repair, `tsc -b` got further but
aborted at:

```
src/lib/utils.ts(23,17): error TS2322: Type 'Uint8Array<ArrayBufferLike>' is not assignable to type 'BlobPart'.
  ...
    Type 'SharedArrayBuffer' is not assignable to type 'ArrayBuffer'.
```

### Why TS 5.7+ enforces this

Up through TS 5.6, `Uint8Array` was a non-generic type whose backing
buffer was implicitly `ArrayBuffer`. TS 5.7 made `Uint8Array` generic
over its buffer type — the *default* is now
`Uint8Array<ArrayBufferLike>`, where `ArrayBufferLike =
ArrayBuffer | SharedArrayBuffer`. Meanwhile, the DOM lib's `BlobPart`
union accepts only `ArrayBufferView<ArrayBuffer>` (no
`SharedArrayBuffer`-backed views, because passing a shared buffer to
`new Blob` is unsound across worker boundaries).

The compiler can no longer auto-narrow a default `Uint8Array` down to
the `BlobPart`-compatible form, so callers have to assert / re-wrap.

### Original code at the offending line

```ts
export function downloadBlob(content: string | Uint8Array, filename: string, mimeType = 'application/octet-stream') {
  const blob = content instanceof Uint8Array
    ? new Blob([content], { type: mimeType })   // ← TS2322 here
    : new Blob([content], { type: mimeType });
  ...
}
```

### Approach taken: **C** (re-wrap the Uint8Array)

Approach B (use the string directly) doesn't apply because
`downloadBlob` genuinely needs to handle binary payloads —
`CertificateDetail.tsx` calls it with the output of `pemToDer` to
download `.der` files.

The fix re-wraps the incoming `Uint8Array` through
`new Uint8Array(arrayLike)`, whose lib.dom.d.ts overload returns the
narrower `Uint8Array<ArrayBuffer>` (which satisfies `BlobPart`):

```ts
export function downloadBlob(
  content: string | Uint8Array,
  filename: string,
  mimeType = 'application/octet-stream',
): void {
  const part: BlobPart =
    typeof content === 'string' ? content : new Uint8Array(content);
  const blob = new Blob([part], { type: mimeType });
  ...
}
```

Side improvements applied to the same function:

- Added explicit `: void` return type (lint hygiene under the project's
  strict-mode posture).
- Collapsed the duplicated ternary branches that were both calling
  `new Blob([content], …)` — now a single `new Blob([part], …)` after
  the union has been narrowed via `typeof`.

### Defensive change in `pemToDer`

The function previously returned `Uint8Array` (the default
`Uint8Array<ArrayBufferLike>`). Tightened to
`Uint8Array<ArrayBuffer>` so any *future* caller passing this output
straight to `new Blob` won't reproduce the same TS2322:

```ts
-export function pemToDer(pem: string): Uint8Array {
+export function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
```

The implementation already constructs the array via
`new Uint8Array(bin.length)`, which the new lib types as
`Uint8Array<ArrayBuffer>` automatically — so runtime behaviour is
unchanged, only the public type is more useful.

### Audit results — no other locations needed fixing

```
$ grep -rn "new Blob\|Uint8Array\|TextEncoder" frontend/src/
src/lib/utils.ts:21  ← fixed (downloadBlob signature)
src/lib/utils.ts:22  ← fixed (instanceof branch removed in favour of typeof)
src/lib/utils.ts:23  ← FIXED (the failing line)
src/lib/utils.ts:24  ← removed (string branch collapsed)
src/lib/utils.ts:51  ← comment, no action
src/lib/utils.ts:54  ← tightened return type defensively
src/lib/utils.ts:60  ← Uint8Array(length) constructor — already typed as <ArrayBuffer>
src/pages/SignCertificate.tsx:47  ← `new Blob([csrText], …)` — string is a valid BlobPart, fine
```

No other call sites needed changes. `SignCertificate.tsx`'s
`new Blob([csrText], …)` passes a `string` — already a `BlobPart`.

### Constraints honoured

- Strict mode untouched (no `skipLibCheck` flip, no `// @ts-ignore`,
  no `any`).
- TypeScript version unchanged (`5.7.2` per `package.json`).
- Root cause fixed (proper buffer-type narrowing), not symptom
  patched.

### Files touched

| Path | Change |
|---|---|
| `frontend/src/lib/utils.ts` | Re-wrap `Uint8Array` before `new Blob`; tighten `pemToDer` return type. |
| `tasks/lessons.md` | New lesson appended. |
| `BUGFIX_REPORT.md` | This entry appended. |

---

## Fix: MutableHeaders has no .pop() method

### Symptom

Every request hitting `ca-api` 500'd with:

```
File "/app/src/middleware.py", line 85, in request_id_response_header
    response.headers.pop("server", None)
    ^^^^^^^^^^^^^^^^^^^^
AttributeError: 'MutableHeaders' object has no attribute 'pop'
```

### Root cause

`Response.headers` is a Starlette `MutableHeaders`, which is *not* a
`dict`. Its mutation surface is intentionally minimal:

| Operation | Supported? |
|---|---|
| `headers[key]`             (read)             | ✅ `__getitem__` |
| `headers[key] = value`     (write)            | ✅ `__setitem__` |
| `del headers[key]`         (delete)           | ✅ `__delitem__` |
| `key in headers`           (membership)       | ✅ `__contains__` |
| `headers.get(key, default)` (safe read)       | ✅ |
| `headers.append(key, value)` (multi-value)    | ✅ |
| `headers.update(other)`    (bulk merge)       | ✅ |
| `headers.pop(key, default)`                   | ❌ **AttributeError** |
| `headers.popitem()`                           | ❌ |
| `headers.setdefault(key, default)`            | ❌ |

The middleware was written assuming dict-like semantics. The
`.pop("server", None)` call worked by lucky coincidence in dev with
some Starlette versions where `MutableHeaders` *did* inherit a
`pop` from a base class, but the bundled version doesn't expose it.

### Original code (line 85)

```python
# Hide the default `Server: uvicorn` banner.
response.headers.pop("server", None)
```

### Fix applied

Replaced with the in/del idiom from the Starlette docs:

```python
# Hide the default `Server: uvicorn` banner. Starlette's
# MutableHeaders supports `__contains__` and `__delitem__` but not
# `.pop()` — the official idiom is the two-step in/del.
if "server" in response.headers:
    del response.headers["server"]
```

Functionally equivalent: still strips the `Server` header, never
raises if absent. No try/except needed — the membership check is
explicit and cheap (Starlette stores headers as a list of pairs and
iterates once for `__contains__`; same cost a `.pop()` would have
had).

### Audit of other call sites

```
$ grep -rn "headers\.(pop|popitem|setdefault)|\.headers\[" api/src/
api/src/middleware.py:64    response.headers["X-Request-ID"] = request_id   # __setitem__ — fine
api/src/middleware.py:83    response.headers["X-Request-ID"] = rid          # __setitem__ — fine
api/src/middleware.py:85    response.headers.pop("server", None)            # FIXED

$ grep -rn "headers\.get\(" api/src/
api/src/middleware.py:28           request.headers.get("X-Request-ID")…    # Request.headers — read-only, .get() supported
api/src/routes/certificates.py:56  request.headers.get("x-forwarded-for")  # Request.headers — read-only, fine
```

No other locations affected. Both `.headers.get()` calls are on
`Request.headers` (Starlette's immutable `Headers`, where `.get()`
is part of the public API and not chained with mutation), and both
`__setitem__` calls are supported by `MutableHeaders`.

### Constraints honoured

- Middleware logic untouched — the intent (strip the `Server`
  header for security) is preserved exactly.
- No new dependencies.
- No `try/except` wrapper — the explicit `if … in … : del …`
  pattern is what Starlette's own examples use.

### Files touched

| Path | Change |
|---|---|
| `api/src/middleware.py` | Lines 84–85: replaced `.pop()` with the `if/del` idiom (and added an inline comment explaining why). |
| `tasks/lessons.md` | New lesson appended. |
| `BUGFIX_REPORT.md` | This entry appended. |

---

## 2026-07-26 — CA cannot issue certificates with an IP SAN

### Bug

The X-Road Central Server (10.70.4.93) could not serve the Global
Configuration over HTTPS. The Security Server reported:

```
Erro de E/S - (certificate_unknown) No subject alternative names present
```

The anchor addresses the Central Server by literal IP
(`https://10.70.4.93/internalconf`); there is no DNS in the environment
and the whole GDF federation is IP-addressed (10.70.4.21, .75, .104,
.93). The HTTP endpoint kept working, so the outage was partial.

Underneath the X-Road symptom: `POST /api/v1/sign` with `profile=auth`
fails for **any** CSR carrying an IP SAN. `openssl ca` aborts while
loading the extension section from the generated `-extfile`.

### Root cause

`extract_subject_alt_name()` reads the **textual** output of
`openssl req -text -noout` and returns the SAN line verbatim.
`build_auth_san_override()` then interpolates that string straight into
the `subjectAltName =` directive of the extfile.

The two OpenSSL grammars disagree on how an IP SAN is spelled:

| Context | Spelling |
|---|---|
| `openssl req -text` output (human-readable) | `IP Address:10.70.4.93` |
| `x509v3_config` extension file (machine-parsed) | `IP:10.70.4.93` |

So the extfile received `subjectAltName = IP Address:10.70.4.93`, which
is not valid config syntax, and `openssl ca` refused the section.

DNS SANs were never affected: `DNS:` is spelled identically in both
renderings, which is why the defect stayed hidden — every CSR issued
until now used DNS names or no SAN at all.

This is the same *class* of defect as the 2026-05-06 entry
"Auth-with-SAN extfile rejected by `openssl ca`" in the same function:
values copied verbatim from a context with a different grammar. That
one was about SKI/AKI; this one is about the SAN value itself.

### Fix

One normalization at the top of `build_auth_san_override()`, applied
identically to **both** copies of the script:

```diff
 def build_auth_san_override(san):
     """Inline OpenSSL extensions section used when auth CSR has SAN."""
+    # openssl req -text renderiza SAN de IP como "IP Address:x.x.x.x",
+    # sintaxe inválida em config OpenSSL (exige "IP:"). Sem esta
+    # normalização, openssl ca aborta ao carregar a seção de extensões.
+    san = san.replace("IP Address:", "IP:")
     return (
         "[ extensions_auth ]\n"
```

`extract_subject_alt_name()` was deliberately left alone: it mirrors the
upstream `sign_req.sh` reading strategy, and narrowing the fix to the
consumer keeps the blast radius at one line.

### Why both copies

`sign.py` exists twice in this repo as byte-identical files feeding two
different images:

| Source | Dockerfile | Image | Role |
|---|---|---|---|
| `api/scripts/sign.py` | `api/Dockerfile:70` | `ca-api` | **the actual signer** — `src/ca_operations.py` runs `python3 /usr/local/bin/sign.py <profile>` in this container |
| `ca/scripts/sign.py` | `ca/Dockerfile:28` | `ca` | same path, separate copy |

Both land at `/usr/local/bin/sign.py`, so inspecting the *destination*
path cannot tell them apart. Patching only `ca/scripts/sign.py` would
have rebuilt `ca-api` with an unfixed script.

### Evidence

Pre-patch behaviour, reproduced by loading the HEAD version of the
script and calling the function directly:

```
PRE-PATCH  -> 'subjectAltName = IP Address:10.70.4.93'
assert IP: -> False
```

Post-patch, `pytest`:

```
tests/unit/test_sign_script.py ......                          [100%]
============================== 68 passed in 3.88s ==============================
```

New coverage in `api/tests/unit/test_sign_script.py`: DNS-only SAN
unchanged, IP-only normalized, mixed SAN, multiple IPs, auth extension
profile preserved, plus a digest guard asserting the two script copies
stay byte-identical.

### Operator validation (pending — must run on the server)

Not executed in this commit: it was prepared on a Windows workstation
with no Docker daemon. To be run on AWSXSEG-GDF-CA-01:

```bash
docker compose build ca-api
docker compose up -d ca-api
docker compose exec -T ca-api grep -n "IP Address" /usr/local/bin/sign.py   # must match

openssl req -newkey rsa:2048 -nodes -keyout /tmp/t.key -out /tmp/t.csr \
  -subj "/C=BR/O=GDF/CN=10.70.4.93" -addext "subjectAltName=IP:10.70.4.93"

curl -sS -X POST http://localhost:8888/api/v1/sign \
  -H "X-API-Key: $API_KEY" -F "profile=auth" -F "csr=@/tmp/t.csr" > /tmp/t.json

python3 -c 'import json;print(json.load(open("/tmp/t.json"))["certificate"])' > /tmp/t.crt
openssl x509 -in /tmp/t.crt -noout -ext subjectAltName -ext extendedKeyUsage
```

Gate: output must contain `IP Address:10.70.4.93` **and**
`TLS Web Server Authentication`. Then revoke the test certificate — it
consumes serial `0E`, which is not recyclable.

### Files touched

| Path | Change |
|---|---|
| `api/scripts/sign.py` | `build_auth_san_override()`: SAN normalization + explanatory comment (4 lines). This is the copy `ca-api` executes. |
| `ca/scripts/sign.py` | Identical change, preserving the byte-for-byte invariant between the two copies. |
| `api/tests/unit/test_sign_script.py` | New — 6 tests covering SAN normalization and copy divergence. |
| `tasks/lessons.md` | Two lessons appended. |
| `tasks/todo.md` | Debt registered: consolidate the duplicated `sign.py`. |
| `BUGFIX_REPORT.md` | This entry appended. |


---

## 2026-07-29 — Stored serials lost their leading zero, breaking revocation

### Bug

`POST /api/v1/revoke/<serial>` failed for every certificate whose serial
has an odd number of hex digits — which is every serial below `0x10`,
i.e. all 15 certificates issued so far:

```
ERROR: Certificate file not found: /home/ca/CA/newcerts/E.pem
```

`GET /api/v1/certificate/<serial>` was affected by the same cause and
returned `certificate: null` for those serials.

### Root cause

OpenSSL writes serials with an **even** number of uppercase hex digits.
Serial 14 appears in `index.txt` as `0E` and the issued certificate is
written to `newcerts/0E.pem`.

`api/src/ca_operations.py:serial_to_hex()` was a bare
`format(serial_int, "X")`, which drops the leading zero and produces
`E`. The value stored in `certificates.serial` therefore did not match
the filename OpenSSL had just created, and every lookup that maps a
stored serial back to a file missed.

The defect is invisible for serials `0x10` and above, where
`format(int, "X")` already yields an even digit count. It reappears for
`0x100`–`0xFFF`, and so on.

### Not a symptom of this bug

`GET /api/v1/certificates` (the list endpoint) returns
`certificate: null` for every row **by design** — the list handler builds
each item with `CertificateResponse.model_validate(row, from_attributes=True)`
and the `Certificate` SQLModel has no `certificate` column. Only the
single-certificate endpoint reads the PEM off the shared volume. This was
initially misread as evidence of the serial bug.

### Fix

| Concern | Change |
|---|---|
| New rows | `serial_to_hex()` left-pads odd-length output |
| Existing rows | `api/migrations/002_normalize_serial_padding.sql` |
| Serials typed by hand | `revoke.py:resolve_cert()` tries the padded and the unpadded filename |

Migration 002 is deliberately defensive: it touches only rows whose
serial is odd-length **and** pure hexadecimal, and skips any row whose
padded form is already taken rather than aborting on the UNIQUE
constraint over `certificates.serial`. `audit_log.serial` is normalised
too, because the certificate detail page filters the trail by the padded
serial and would otherwise show an empty history for every certificate
issued before the fix.

A follow-up commit replaced `length(serial) % 2` with
`mod(length(serial), 2)`. SQLAlchemy's `exec_driver_sql` reaches
`do_execute()` with an empty parameter dict rather than
`do_execute_no_params()` — that branch requires
`execution_options={"no_parameters": True}`, which `db.py` does not pass —
so psycopg2 interpolates and a bare `%` raises.

### Validation

- `pytest` green, including a round-trip test asserting
  `serial_to_hex(int(serial, 16)) == serial` for 500 generated serials
- `api/migrations/verify_002.sh` runs the real migration file inside a
  throwaway schema in a rolled-back transaction, seeded with the 15
  production serials, and asserts they become `01`–`0F` in both tables,
  that re-running moves nothing, and that a colliding or non-hex serial
  is left alone

**Pending on the server:** migration 002 has not been applied to the live
database at 10.70.4.46. The suite never executes `.sql` files — the test
schema is built from the SQLModel classes against in-memory SQLite — so
the only real exercise of this migration is the first `ca-api` restart
after deploy. Watch for `migration_applied` in the startup log, then
confirm no odd-length serial remains.

### Files touched

| Path | Change |
|---|---|
| `api/src/ca_operations.py` | `serial_to_hex()` pads to an even digit count |
| `api/scripts/revoke.py` | `resolve_cert()` accepts padded and unpadded forms. This is the copy `ca-api` executes. |
| `ca/scripts/revoke.py` | Identical change, preserving the byte-for-byte invariant. |
| `api/migrations/002_normalize_serial_padding.sql` | New — normalises `certificates` and `audit_log`. |
| `api/migrations/verify_002.sh` | New — verifies 002 against production-shaped data. |
| `api/tests/unit/test_ca_operations.py` | `test_serial_to_hex_matches_legacy_format` replaced by tests for the OpenSSL format. |
