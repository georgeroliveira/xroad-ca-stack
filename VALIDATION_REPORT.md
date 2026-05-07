# X-Road CA Docker Stack — Validation Report

**Date:** 2026-05-06
**Reference:** `ansible/roles/xroad-ca/` (official X-Road Ansible role)
**Scope:** OpenSSL/PKI configuration only. Docker architecture, REST API,
PostgreSQL backend, Prometheus monitoring, ACME, and backup features
are preserved as-is.

---

## CRITICAL DIFFERENCES FOUND

### 1. `[extensions_auth]` keyUsage was incomplete (BLOCKER)

- **Ansible original** (`files/home/ca/CA/CA.cnf`):

  ```ini
  [extensions_auth]
  subjectKeyIdentifier = hash, issuer:always
  authorityKeyIdentifier = keyid:always, issuer:always
  basicConstraints = CA:FALSE
  keyUsage = critical, digitalSignature, keyEncipherment, dataEncipherment, keyAgreement
  ```

- **Docker stack** (old `init.sh` heredoc):

  ```ini
  [ extensions_auth ]
  basicConstraints = CA:FALSE
  subjectKeyIdentifier = hash
  authorityKeyIdentifier = keyid,issuer
  keyUsage = critical, digitalSignature
  extendedKeyUsage = clientAuth
  ```

- **Impact:** **CRITICAL.** X-Road authentication certificates require
  `keyEncipherment, dataEncipherment, keyAgreement` for the MTLS
  handshake between Security Servers. Without them the auth cert is
  rejected by the X-Road message router. The Docker version was
  missing all three. The extra `extendedKeyUsage = clientAuth` was
  also in the wrong place — official adds it dynamically only when the
  CSR carries a SubjectAltName (see `sign_req.sh`).
- **Action:** Adjusted to match official byte-for-byte.

### 2. `[tsa_*]` keyUsage was wrong (BLOCKER)

- **Ansible original** (`[tsa_ext]`):

  ```ini
  extendedKeyUsage = critical,timeStamping
  keyUsage = critical,nonRepudiation
  ```

- **Docker stack** (old `[tsa_cert]`):

  ```ini
  keyUsage = critical, digitalSignature
  extendedKeyUsage = critical, timeStamping
  ```

- **Impact:** **CRITICAL.** RFC 3161 timestamping certificates issued
  for X-Road must carry `nonRepudiation` (per the X-Road TSP profile).
  `digitalSignature` is incorrect and will cause Security Servers to
  reject TSA timestamps. Fixed.
- **Action:** Renamed section to `tsa_ext` and corrected keyUsage to
  `critical,nonRepudiation`.

### 3. `policy_anything` was missing X-Road-specific DN attributes (BLOCKER)

- **Ansible original** (`policy_loose`):

  ```ini
  countryName             = optional
  stateOrProvinceName     = optional
  localityName            = optional
  organizationName        = optional
  organizationalUnitName  = optional
  commonName              = supplied
  emailAddress            = optional
  domainComponent         = optional
  serialNumber            = optional
  businessCategory        = optional
  ```

- **Docker stack** (old `policy_anything`):

  ```ini
  countryName        = optional
  stateOrProvinceName= optional
  localityName       = optional
  organizationName   = optional
  organizationalUnitName = optional
  commonName         = supplied
  emailAddress       = optional
  ```

- **Impact:** **CRITICAL.** X-Road sign certificates carry a
  `serialNumber` DN field (e.g. `serialNumber=FI/cadev-ss1/GOV`,
  documented in `TESTCA.md` §9.2). Without `serialNumber = optional`
  in the policy, OpenSSL refuses to issue the certificate with the
  message *"The serialNumber field needed to be the same in the CA
  certificate"*. `domainComponent` and `businessCategory` are also
  required by some X-Road CA profiles.
- **Action:** Renamed to `policy_loose` (matching official) and added
  the three missing fields.

### 4. `copy_extensions = copy` was enabled (SECURITY)

- **Ansible original:** absent.
- **Docker stack:** `copy_extensions = copy` in `[CA_default]`.
- **Impact:** **HIGH security.** Allows any extension present in a CSR
  to be carried over to the issued certificate, including
  `basicConstraints CA:TRUE`, attacker-chosen `keyUsage`, or arbitrary
  EKU. Combined with the missing SAN handling in `sign.py`, this was
  the only way SAN ever made it into the certificate, but it does so
  by trusting unfiltered CSR content.
- **Action:** Removed. Replaced with explicit SAN extraction in
  `sign.py` (matching official `sign_req.sh`).

### 5. `sign.py` did not handle SubjectAltName (HIGH)

- **Ansible original** (`files/home/ca/CA/sign_req.sh`):

  ```bash
  if [ "$1" == "auth" ]; then
    subjectAltName=$(openssl req -in csr/${SER}.csr -text -noout \
      | grep -A1 "Subject Alternative Name" | tail -n1 | sed 's/^[ \t]*//')
    if [ ! -z "$subjectAltName" ]; then
      extensionsOverride="
  [ auth_ext ]
  basicConstraints = CA:FALSE
  keyUsage = critical, digitalSignature, keyEncipherment, dataEncipherment, keyAgreement
  extendedKeyUsage = clientAuth, serverAuth
  subjectAltName = ${subjectAltName}
  "
    fi
  fi
  ```

- **Docker stack:** No SAN handling whatsoever. Auth CSRs with SAN
  produced certificates without SAN (silently breaking nginx/web
  proxies that rely on SAN matching).
- **Impact:** **HIGH.** Auth certs for Security Servers fronted by
  nginx with SAN-based vhosts won't validate. Also, the official
  raises `extendedKeyUsage = clientAuth, serverAuth` only in this
  branch, which is required for SS-to-SS dual role.
- **Action:** Re-implemented in `sign.py` using a temporary
  `-extfile` override, matching the official sed-string verbatim.

### 6. `sign.py` was reading "Serial Number" from stderr (BUG)

- The previous implementation parsed `result.stderr` for a
  `Serial Number:` line and used the first hex chunk. OpenSSL prints
  the serial in two different formats (`Serial Number: 5 (0x5)` vs
  `Serial Number: 05`) and the parsing was fragile. With `-batch`
  mode the line is also written to stdout depending on OpenSSL build.
- **Action:** Use the value of `serial` file *before* signing (the
  serial OpenSSL is about to allocate) and fall back to regex parsing
  only if the predicted file is absent.

---

## NON-CRITICAL DIFFERENCES (preserved Docker behaviour)

### A. Default key size: 4096 vs 3072

- **Ansible:** `default_bits = 3072`
- **Docker:** `default_bits = 4096`
- **Decision:** **Kept Docker value.** 4096 is stronger and there is
  no X-Road profile that mandates 3072.

### B. `default_days` in `[CA_default]`: 7300 vs 375

- **Ansible:** 375 (overridden to 7300 on every `openssl ca` call).
- **Docker:** 7300.
- **Decision:** **Kept Docker value.** All issuance commands also
  pass `-days 7300` explicitly so the visible behaviour is identical.

### C. Initial CRL generation in `init.sh`

- **Ansible:** does not generate a CRL during initialisation; the
  CRL is created lazily on first revocation, and the systemd-managed
  `nginx` serves whatever exists.
- **Docker:** generates an initial empty CRL.
- **Decision:** **Kept Docker behaviour.** The Docker OCSP responder
  starts immediately and must be able to read a CRL on first request.

### D. CRL auto-updater container

- **Ansible:** none — CRL is regenerated only on revocation.
- **Docker:** dedicated `crl-updater` service running every hour.
- **Decision:** **Kept.** Defensive and mirrors what production CAs do.

### E. Subject DN format in `init.sh`

- **Ansible:** `/O=$DN_CA_O/CN=$DN_CA_CN` (no Country).
- **Docker (old):** `/C=FI/O=...` (hard-coded `FI`).
- **Decision:** **Reverted to no-Country form** to match official
  exactly. If the user wants a country in the CA subject, they should
  override the `DN_*` variables (which already accept arbitrary
  `/C=.../O=.../CN=...` style — no code change needed because we
  build the subject from individual fields).
- **Action:** Removed hard-coded `/C=FI/` prefix.

### F. Section names: `ocsp_cert`, `tsa_cert` → `ocsp`, `tsa_ext`

- Renamed to match official so any future copy-paste from upstream
  scripts (e.g. `intermediate.sh`) just works.

---

## ADJUSTMENTS MADE

### `ca/CA/CA.cnf` (NEW)

Created as a faithful port of the official `CA.cnf`. Replaces the
inline heredoc previously embedded in `init.sh`.

Key sections present:

- `[CA_default]` and `[CA_intermediate]` (intermediate path for
  future multi-tier CA expansions, unused today but required if the
  upstream `intermediate.sh` is ever copied in).
- `[policy_strict]` and `[policy_loose]` — full official set of
  permitted DN attributes including `serialNumber`, `domainComponent`,
  `businessCategory`.
- `[v3_ca]`, `[v3_intermediate_ca]`, `[crl_ext]`, `[usr_cert]`,
  `[server_cert]` — verbatim from official.
- `[ocsp]`, `[tsa_ext]` — verbatim from official; `[tsa_ext]` uses
  `critical,nonRepudiation` keyUsage.
- `[sign_ext]`, `[auth_ext]` — legacy synchronous-CLI extensions
  (used by `sign_req.sh` only, kept for parity).
- `[extensions_sign]`, `[extensions_auth]` — used by ACME and the
  REST API. `extensions_auth` carries the full
  `digitalSignature, keyEncipherment, dataEncipherment, keyAgreement`
  bitmask required by X-Road.

### `ca/init.sh`

- Removed inline CA.cnf heredoc; CA.cnf is now provided by the image.
- Subject DN now matches official: `/O=$DN_CA_O/CN=$DN_CA_CN` (no C).
- DN env-var defaults updated to match
  `ansible/roles/xroad-ca/defaults/main.yml`
  (`X-Road Test CA`, `Test CA`, `Test OCSP`, `Test TSA`).
- `$DN_OCSP_O` and `$DN_TSA_O` now default to `$DN_CA_O`
  (matches the Ansible template's `{{ xroad_ca_o }}` chaining).
- Added explicit `csr/` directory creation (was implicit before).
- OCSP CSR is now written to `csr/ocsp.csr.pem` (was `certs/`).
- TSA CSR is now written to `csr/tsa.csr.pem` (was `certs/`).
- OCSP signing uses `-extensions ocsp` (was `ocsp_cert`).
- TSA signing uses `-extensions tsa_ext` (was `tsa_cert`).
- Added `chmod 0664 serial crlnumber` to match official permission
  model (group `ca` writable).
- Added `index.txt.attr` creation (official creates it; OpenSSL
  generates it on demand otherwise but this is harmless and matches).
- Idempotency lock file renamed `.init` (was `.initialized`) to
  match official.

### `ca/scripts/sign.py`

- Implemented `mkdir`-based lock around the signing operation,
  matching `sign_req.sh` (prevents `index.txt` corruption under
  concurrent requests from the API and ACME).
- `MAX_CSR_BYTES = 10000` cap (matches official `sign_req.sh`).
- DER + PEM CSR auto-detection (matches official `INFORM` logic).
- CSR is normalised to `csr/<SERIAL>.csr` before passing to
  `openssl ca` (matches official; the file becomes part of the audit
  trail).
- For `auth` profile, SubjectAltName is extracted from the CSR
  (`openssl req -text -noout`) and an inline
  `[ extensions_auth ]` override section is built and passed via
  `-extfile`. The override carries the full keyUsage bitmask **plus**
  `extendedKeyUsage = clientAuth, serverAuth` and the requested SAN
  — exactly mirroring `sign_req.sh`.
- Serial number is read from the `serial` file *before* invoking
  `openssl ca`, so the resulting `newcerts/<SERIAL>.pem` filename is
  predictable. Falls back to regex parse if the file is missing.

### `ca/scripts/revoke.py`

- Same `mkdir`-based lock as `sign.py` (prevents revocation racing
  signing).
- CRL refresh kept (Docker improvement; OCSP needs immediate
  visibility of the change since responses can be cached).

---

## COMPATIBILITY VERIFICATION

- [x] Extensions `extensions_auth` / `extensions_sign` match X-Road
      requirements byte-for-byte against
      `ansible/roles/xroad-ca/files/home/ca/CA/CA.cnf`.
- [x] OCSP responder extension (`[ocsp]`) matches official.
- [x] TSA certificate extension (`[tsa_ext]`) matches official, with
      correct `nonRepudiation` keyUsage.
- [x] Policy `policy_loose` includes `serialNumber`,
      `domainComponent`, `businessCategory`.
- [x] Key sizes ≥ official minimum (4096 ≥ 3072).
- [x] Validity periods: CA 7300 days, OCSP 7300 days, TSA 7300 days,
      issued certs 7300 days — all match official.
- [x] CSR maximum size enforced (10 000 bytes, matches official).
- [x] DER + PEM CSR auto-detection (matches official).
- [x] SubjectAltName copy for auth certs (matches official
      `sign_req.sh`).
- [x] Concurrent-signing lock (matches official `sign_req.sh`).
- [x] `copy_extensions = copy` removed (security hardening).

---

## TESTING CHECKLIST

The following must be exercised against the rebuilt stack before
declaring a release:

- [ ] `docker-compose down -v && docker-compose build && docker-compose up -d`
- [ ] `docker logs xroad-ca-core` shows
      `=== CA Initialization Complete ===` and exits cleanly.
- [ ] `openssl x509 -in /home/ca/CA/certs/ca.cert.pem -noout -text`
      shows `keyUsage: critical, Digital Signature, Certificate Sign,
      CRL Sign`.
- [ ] `openssl x509 -in /home/ca/CA/certs/tsa.cert.pem -noout -text`
      shows `keyUsage: critical, Non Repudiation` and
      `extendedKeyUsage: critical, Time Stamping`.
- [ ] `openssl x509 -in /home/ca/CA/certs/ocsp.cert.pem -noout -text`
      shows `keyUsage: critical, Digital Signature` and
      `extendedKeyUsage: critical, OCSP Signing`.
- [ ] Generate a sign CSR with a `serialNumber=FI/cadev-ss1/GOV`
      DN and submit it to `/api/v1/sign?profile=sign`. Confirm the
      issued certificate carries the same serialNumber DN field.
- [ ] Generate an auth CSR with `subjectAltName=DNS:ss1.example.org`
      and submit it to `/api/v1/sign?profile=auth`. Confirm the issued
      certificate carries the SAN and
      `extendedKeyUsage: TLS Web Client Authentication, TLS Web Server
      Authentication`.
- [ ] OCSP request via the X-Road Security Server returns
      `Certificate Status: good`.
- [ ] TSA timestamp via `openssl ts -query` and `openssl ts -reply`
      returns a valid signed timestamp.
- [ ] Import CA, OCSP, TSA certs to X-Road Central Server using
      `FiVRKCertificateProfileInfoProvider` (per `TESTCA.md` §8) — no
      validation errors.
- [ ] Revoke a cert via `/api/v1/revoke/<serial>`; OCSP query for the
      same serial reports `revoked` within the next OCSP fetch.

---

## FILES CHANGED

| Path                          | Status   | Notes |
|-------------------------------|----------|-------|
| `ca/CA/CA.cnf`                | NEW      | Faithful port of official CA.cnf with all critical sections fixed. |
| `ca/init.sh`                  | REWRITE  | Mirrors official template structure. No more inline heredoc. |
| `ca/scripts/sign.py`          | REWRITE  | Adds SAN handling, locking, DER/PEM detection, size cap. |
| `ca/scripts/revoke.py`        | UPDATE   | Adds locking. CRL refresh preserved. |

The Docker architecture (PostgreSQL backend, Flask REST API,
Prometheus metrics, ACME container, Grafana, backup container, nginx
reverse proxy, CRL updater) is **unchanged**.
