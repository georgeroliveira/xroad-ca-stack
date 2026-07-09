#!/bin/bash
# Container entrypoint for the X-Road CA.
# Runs as root so it can chown the named-volume mount points (Docker
# resets them to root:root regardless of image-time chown).
#
# Initialization is deferred when DN_* is not set in the environment:
#   - Setup wizard (POST /api/v1/setup/initialize), or
#   - Legacy .env with all DN_* variables (auto-init on first boot).
set -e

CA_HOME="/home/ca/CA"
LOG_DIR="/var/log/ca"
MARKER="${CA_HOME}/.initialized"

echo "=== Entrypoint: Adjusting permissions for Docker volumes ==="
chown -R ca:ca "${CA_HOME}" "${LOG_DIR}"
chmod 700 "${CA_HOME}/private" 2>/dev/null || mkdir -p "${CA_HOME}/private" && chmod 700 "${CA_HOME}/private"
echo "=== Permissions adjusted ==="

CA_SEED="/usr/share/ca-seed"
if [ ! -f "${CA_HOME}/CA.cnf" ] && [ -f "${CA_SEED}/CA.cnf" ]; then
    echo "=== Seeding CA template files into empty volume ==="
    cp -a "${CA_SEED}/." "${CA_HOME}/"
    chown -R ca:ca "${CA_HOME}"
    chmod 700 "${CA_HOME}/private" 2>/dev/null || true
    echo "=== CA template seeded (awaiting init or setup wizard) ==="
fi

dn_ready=true
for var in DN_CA_O DN_CA_CN DN_OCSP_CN DN_TSA_CN; do
    if [ -z "${!var:-}" ]; then
        dn_ready=false
        break
    fi
done

if [ -f "${CA_HOME}/certs/ca.cert.pem" ] || [ -f "${MARKER}" ]; then
    echo "=== CA already initialized ==="
elif [ "$dn_ready" = "true" ]; then
    echo "=== First run: auto-initializing CA from environment DN_* ==="
    su ca -c "cd ${CA_HOME} && ${CA_HOME}/init.sh"
    touch "${MARKER}"
    chown ca:ca "${MARKER}"
    echo "=== CA initialized successfully ==="
else
    echo "=== CA not initialized — awaiting setup wizard or DN_* in .env ==="
fi

echo "=== Container ready ==="
exec tail -f /dev/null
