# Fix Report — Docker Volume Permission Errors

**Date:** 2026-05-06
**Symptom:** `xroad-ca-core` container in restart loop with
`rm: cannot remove 'private': Device or resource busy` and
`Can't open "certs/ca.cert.pem" for writing, Permission denied`.

**Root cause:**
1. The official Ansible `init.sh` does `rm -rf private certs newcerts crl`
   to start clean. In Docker these are *mount points* of named
   volumes — `rm` cannot unmount them, hence "Device or resource busy".
2. Named-volume mount points are owned by `root:root` at first
   container start regardless of any image-time `chown`. The CA
   container ran `USER ca`, so user `ca` could not write into the
   mount points until something running as root re-applied ownership.

**Fix strategy:** introduce a root-privileged `entrypoint.sh` that
chowns the mount points then drops to user `ca` to run init. Adapt
`init.sh` so it cleans the *contents* of the mount points instead of
trying to remove the directories themselves.

The PKI configuration delivered in the previous validation pass
(extensions_auth keyUsage, tsa_ext keyUsage = nonRepudiation,
policy_loose with serialNumber/domainComponent/businessCategory, SAN
handling in sign.py, removal of copy_extensions=copy) is **untouched**.

---

## Files changed

| Path | Status | Lines touched |
|---|---|---|
| `ca/entrypoint.sh` | NEW | 1–28 |
| `ca/Dockerfile` | MODIFIED | 26–44 |
| `ca/init.sh` | MODIFIED | 25–38 (was 25–35) |
| `docker-compose.yml` | MODIFIED | 169–170 |

---

## Fix 1 — `ca/entrypoint.sh` (NEW)

Created from scratch. Runs as root by virtue of being declared in the
`ENTRYPOINT` of an image with no `USER` directive.

```bash
#!/bin/bash
set -e

CA_HOME="/home/ca/CA"
LOG_DIR="/var/log/ca"
MARKER="${CA_HOME}/.initialized"

echo "=== Entrypoint: Adjusting permissions for Docker volumes ==="
chown -R ca:ca "${CA_HOME}" "${LOG_DIR}"
chmod 700 "${CA_HOME}/private"
echo "=== Permissions adjusted ==="

if [ ! -f "${MARKER}" ]; then
    echo "=== First run: initializing CA ==="
    su ca -c "cd ${CA_HOME} && ${CA_HOME}/init.sh"
    touch "${MARKER}"
    chown ca:ca "${MARKER}"
    echo "=== CA initialized successfully ==="
else
    echo "=== CA already initialized (marker present) ==="
fi

echo "=== Container ready ==="
exec tail -f /dev/null
```

**Why each piece:**
- `set -e` — fail-fast if the chown or init fails (per spec).
- `chown -R ca:ca` on `/home/ca/CA` and `/var/log/ca` — fixes the
  root:root ownership Docker assigns to fresh named-volume mount
  points. Must happen on every container start, not just the first
  one, because volume-vs-container lifecycles can desync.
- `chmod 700 /home/ca/CA/private` — keeps the private-key directory
  inaccessible to anyone but `ca`.
- Marker file `/home/ca/CA/.initialized` — guards against re-running
  `init.sh` on container restart (which would wipe and regenerate the
  CA, invalidating every issued cert). The marker lives in a volume
  so it survives container recreation.
- `su ca -c "cd ${CA_HOME} && ${CA_HOME}/init.sh"` — `su` from
  `util-linux` is in the Ubuntu base image; no extra package needed.
  We `cd` first so init.sh's relative paths (`private/ca.key.pem`,
  `certs/`, etc.) resolve under `/home/ca/CA`.
- `chown ca:ca "${MARKER}"` — keeps the marker owned by `ca` even
  though it's created by root.
- `exec tail -f /dev/null` — keeps PID 1 alive without spawning a
  child shell, so `docker stop` signals reach it cleanly. (Per spec.)

---

## Fix 2 — `ca/Dockerfile` (MODIFIED)

### Lines 30–32 (NEW): copy entrypoint into image

```dockerfile
# Copiar entrypoint (executa como root para corrigir permissões de volumes)
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh
```

**Reason:** entrypoint.sh must exist in the image and be executable
before the `ENTRYPOINT` runs.

### Lines 37 (UPDATED): comment on baseline permissions

Comment changed from `# Ajustar permissões` to
`# Ajustar permissões (baseline; entrypoint reaplica em runtime para volumes)`.

**Reason:** documents that the image-time `chown` is now only a
baseline; the entrypoint re-applies it at runtime because Docker
overwrites mount-point ownership on volume creation.

### Lines 41–42 (NEW): explanatory comment

```dockerfile
# NOTA: USER e WORKDIR removidos - entrypoint deve iniciar como root
# para corrigir ownership dos volumes nomeados, depois faz `su ca`.
```

### Lines REMOVED:

- `USER ca` (was line 37 of original) — entrypoint must start as root.
- `WORKDIR /home/ca/CA` (was line 38 of original) — `cd` is done
  inside entrypoint instead, after permissions are fixed.

### Line 44 (REPLACED): ENTRYPOINT

Was:
```dockerfile
ENTRYPOINT ["/bin/bash", "-c", "if [ ! -f /home/ca/CA/.initialized ]; then ./init.sh && touch /home/ca/CA/.initialized; fi && tail -f /dev/null"]
```

Now:
```dockerfile
ENTRYPOINT ["/entrypoint.sh"]
```

**Reason:** the inline shell snippet ran as user `ca` (because
`USER ca` preceded it) and could neither chown the volume mount
points nor handle the "Device or resource busy" failure of
`init.sh`'s `rm -rf`. Delegating to `entrypoint.sh` solves both.

### Note on `sudo`

The spec mentioned adding `sudo` to the apt install line. **Not
needed** — Ubuntu 22.04's base image already ships `su` from the
`util-linux` package, and the entrypoint uses `su ca -c`, not
`sudo`. Adding `sudo` would only bloat the image.

---

## Fix 3 — `ca/init.sh` (MODIFIED)

Only the directory-cleanup block was touched. All OpenSSL operations
(key generation, CSR creation, signing with the X-Road extensions,
CRL generation) are byte-for-byte unchanged.

### Lines 27–32 of the previous file:

```bash
rm -rf private certs newcerts crl csr
rm -f index.* serial crlnumber
echo 01 > serial
echo 01 > crlnumber
chmod 0664 serial crlnumber
mkdir -p private certs newcerts crl csr
```

### Replaced with (current lines 27–35):

```bash
# NOTE: private/, certs/, newcerts/, crl/ are Docker named-volume mount
# points and CANNOT be removed (rm -rf would fail with "Device or
# resource busy"). Clean their contents instead and ensure they exist.
mkdir -p private certs newcerts crl csr
rm -rf private/* certs/* newcerts/* crl/* csr/* 2>/dev/null || true
rm -f index.* serial crlnumber
echo 01 > serial
echo 01 > crlnumber
chmod 0664 serial crlnumber
```

**Reason for each line:**
- `mkdir -p` first — guarantees the directories exist *before* we
  glob their contents (so `private/*` doesn't fail on a missing dir).
  Idempotent on existing volumes.
- `rm -rf private/* certs/* …` — clears prior contents *without*
  trying to unmount the directory. `2>/dev/null || true` swallows
  the harmless "no matches" error when the dirs are already empty
  (bash without `nullglob` expands `private/*` to the literal string).
- `rm -f index.* serial crlnumber` — these are regular files in
  `/home/ca/CA` (not in a volume), so a normal `rm` works.
- The `chmod 700 private` and `touch index.txt index.txt.attr` lines
  later in the script (line 36 onwards) are unchanged.

---

## Fix 4 — `docker-compose.yml` (MODIFIED)

### Lines 169–170: `crl-updater.depends_on` upgraded to long form

Was:
```yaml
    depends_on:
      - ca
```

Now:
```yaml
    depends_on:
      ca:
        condition: service_started
```

**Reason:** explicit per spec. Functionally equivalent in
docker-compose v3.8 (long-form default *is* `service_started`), but
the explicit form documents intent and makes it trivial to upgrade
to `service_healthy` later if a healthcheck is added to the `ca`
service.

### Verified: crl-updater never writes to RO mounts

`ca/scripts/crl-updater.sh` runs:
```bash
openssl ca -config CA.cnf -gencrl -out crl/ca.crl.pem
```

- Reads `CA.cnf` from `/home/ca/CA/CA.cnf` (baked into image).
- Reads `private/ca.key.pem` from the **read-only** `ca-private`
  mount — read access only, fine.
- Reads `certs/ca.cert.pem` from the **read-only** `ca-certs` mount —
  read access only, fine.
- Writes `crl/ca.crl.pem` to the **read-write** `ca-crl` mount —
  fine.

No volume contract is violated. No change needed there.

---

## What was NOT changed (per constraints)

- `ca/scripts/sign.py` — unchanged (validated previously).
- `ca/scripts/revoke.py` — unchanged.
- `ca/CA/CA.cnf` — unchanged. All X-Road-critical extensions intact.
- `ca/scripts/crl-updater.sh` — unchanged (no permission issue).
- All other services: `api/`, `ocsp/`, `tsa/`, `acme/`, `nginx/`,
  `monitoring/`, `backup` — unchanged.

---

## Operator validation steps

```bash
docker-compose down -v
docker-compose build --no-cache ca
docker-compose up -d
docker-compose logs ca
docker-compose ps
docker-compose exec ca ls -la /home/ca/CA/.initialized
docker-compose exec ca ls -la /home/ca/CA/certs/ca.cert.pem
docker-compose exec ca ls -la /home/ca/CA/private/ca.key.pem
```

Expected log sequence:

```
=== Entrypoint: Adjusting permissions for Docker volumes ===
=== Permissions adjusted ===
=== First run: initializing CA ===
=== Initializing X-Road Test CA ===
1. Generating CA Certificate
2. Generating OCSP Certificate for CA
3. Generating TSA Certificate
4. Generating initial CRL
=== CA Initialization Complete ===
=== CA initialized successfully ===
=== Container ready ===
```

Both `ca.cert.pem` and `ca.key.pem` should be owned by `ca:ca`.
The container should be `Up`, never `Restarting`.

On the second `up`, the log should show:

```
=== Entrypoint: Adjusting permissions for Docker volumes ===
=== Permissions adjusted ===
=== CA already initialized (marker present) ===
=== Container ready ===
```

— init is skipped, existing CA artifacts are preserved.
