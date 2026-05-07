#!/bin/bash
# Container entrypoint for the X-Road CA.
# Runs as root so it can chown the named-volume mount points (Docker
# resets them to root:root regardless of image-time chown), then drops
# to the `ca` user to run the actual CA initialization.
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
