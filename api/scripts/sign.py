#!/usr/bin/env python3
"""
Certificate signing script for X-Road CA.
Docker port of ansible/roles/xroad-ca/files/home/ca/CA/sign_req.sh.

Profile mapping:
  - auth -> [extensions_auth] (X-Road authentication certificate)
  - sign -> [extensions_sign] (X-Road signing certificate)

For auth CSRs that include a SubjectAltName, an inline extensions
override is built (matching the official sign_req.sh behaviour) so the
issued certificate carries clientAuth+serverAuth EKU and the requested
SAN.
"""
import os
import re
import secrets
import subprocess
import sys
import tempfile
import time

CA_DIR = '/home/ca/CA'
CA_CNF = os.path.join(CA_DIR, 'CA.cnf')
LOCK_DIR = os.path.join(CA_DIR, 'lock')
MAX_CSR_BYTES = 10000

# Random serials: 16 bytes, top bit cleared -> 127 bits of entropy.
# Well above the 64-bit floor CA/Browser Forum BR 7.1 asks for, and the
# cleared top bit keeps the DER INTEGER positive without OpenSSL having
# to prepend a 0x00 pad byte (so the encoded serial stays 16 octets).
SERIAL_BYTES = 16

# Certificate lifetime, in days. 1095 = 3 years. The CA used to hard-code
# 7300 (20 years): long enough that a compromised key stays trusted well
# past any realistic rotation, and past the CA's own certificate in some
# deployments. Override per environment with CERT_VALIDITY_DAYS.
DEFAULT_VALIDITY_DAYS = 1095


def acquire_lock(timeout=30):
    """Mirror official sign_req.sh: mkdir-based lock with retry."""
    deadline = time.time() + timeout
    while True:
        try:
            os.mkdir(LOCK_DIR)
            return
        except FileExistsError:
            if time.time() > deadline:
                print("ERROR: CA database is locked", file=sys.stderr)
                sys.exit(1)
            time.sleep(1)


def release_lock():
    try:
        os.rmdir(LOCK_DIR)
    except FileNotFoundError:
        pass


def detect_inform(csr_path):
    with open(csr_path, 'rb') as fh:
        head = fh.read(64)
    return 'PEM' if b'--BEGIN CERTIFICATE REQUEST--' in head else 'DER'


def normalize_csr(input_csr, serial):
    """Convert input CSR into csr/<SERIAL>.csr in PEM form."""
    inform = detect_inform(input_csr)
    out = os.path.join(CA_DIR, 'csr', f'{serial}.csr')
    subprocess.run(
        ['openssl', 'req', '-in', input_csr, '-inform', inform, '-out', out],
        check=True, cwd=CA_DIR,
    )
    return out


def extract_subject_alt_name(csr_path):
    """Return SAN string ("DNS:...,IP:...") or None.

    Mirrors official sign_req.sh: reads CSR text, finds the line after
    "Subject Alternative Name" and trims it.
    """
    result = subprocess.run(
        ['openssl', 'req', '-in', csr_path, '-text', '-noout'],
        capture_output=True, text=True, check=True,
    )
    lines = result.stdout.splitlines()
    for idx, line in enumerate(lines):
        if 'Subject Alternative Name' in line and idx + 1 < len(lines):
            return lines[idx + 1].strip() or None
    return None


def build_auth_san_override(san):
    """Inline OpenSSL extensions section used when auth CSR has SAN."""
    # openssl req -text renderiza SAN de IP como "IP Address:x.x.x.x",
    # sintaxe inválida em config OpenSSL (exige "IP:"). Sem esta
    # normalização, openssl ca aborta ao carregar a seção de extensões.
    san = san.replace("IP Address:", "IP:")
    return (
        "[ extensions_auth ]\n"
        "subjectKeyIdentifier = hash\n"
        "authorityKeyIdentifier = keyid,issuer:always\n"
        "basicConstraints = CA:FALSE\n"
        "keyUsage = critical, digitalSignature, keyEncipherment, "
        "dataEncipherment, keyAgreement\n"
        "extendedKeyUsage = clientAuth, serverAuth\n"
        f"subjectAltName = {san}\n"
    )


def validity_days():
    """Days to sign for, from CERT_VALIDITY_DAYS or the built-in default.

    A malformed value is fatal rather than silently falling back: issuing
    a certificate with an unintended lifetime is not something to
    discover twenty years from now.
    """
    raw = os.environ.get('CERT_VALIDITY_DAYS', '').strip()
    if not raw:
        return DEFAULT_VALIDITY_DAYS

    try:
        days = int(raw)
    except ValueError:
        print(
            f"ERROR: CERT_VALIDITY_DAYS must be an integer, got '{raw}'",
            file=sys.stderr,
        )
        sys.exit(1)

    if days < 1:
        print(
            f"ERROR: CERT_VALIDITY_DAYS must be at least 1, got {days}",
            file=sys.stderr,
        )
        sys.exit(1)

    return days


def generate_serial():
    """Return a fresh random serial as even-length uppercase hex.

    Sequential serials (01, 02, ...) let anyone holding one certificate
    enumerate the CA's output and make the issuance order public. A
    random serial also adds entropy to the to-be-signed bytes, which is
    what defeats chosen-prefix collision attacks on the signature hash.
    """
    while True:
        raw = bytearray(secrets.token_bytes(SERIAL_BYTES))
        raw[0] &= 0x7F
        # Reject a leading zero byte. OpenSSL would keep it in the file
        # name (newcerts/003F….pem), but the API re-derives the serial
        # from the certificate's integer value, where it disappears —
        # serial_to_hex() restores one nibble, not a whole octet. That
        # mismatch is the bug migration 002 had to clean up.
        if raw[0] != 0:
            return bytes(raw).hex().upper()


def write_serial(serial):
    """Point the CA's serial file at `serial` before invoking openssl ca.

    `openssl ca -rand_serial` would generate one too, but it bypasses the
    serial file entirely, so the value we need for csr/<SERIAL>.csr and
    newcerts/<SERIAL>.pem would not be knowable up front. Writing the
    file keeps every path in this script agreeing on one serial, and
    works on any OpenSSL. Callers must hold the CA lock.
    """
    serial_path = os.path.join(CA_DIR, 'serial')
    with open(serial_path, 'w') as fh:
        fh.write(f'{serial}\n')


def sign(csr_data, profile):
    if profile not in ('auth', 'sign'):
        print(f"ERROR: Invalid profile '{profile}'. Use 'auth' or 'sign'",
              file=sys.stderr)
        sys.exit(1)

    if len(csr_data) > MAX_CSR_BYTES:
        print(f"ERROR: CSR too large ({len(csr_data)} bytes)", file=sys.stderr)
        sys.exit(1)

    extension = f'extensions_{profile}'

    # Persist incoming CSR to a temp file so OpenSSL can read it.
    tmp_in = tempfile.NamedTemporaryFile(delete=False, suffix='.csr')
    try:
        tmp_in.write(csr_data)
        tmp_in.flush()
        tmp_in.close()

        acquire_lock()
        try:
            serial = generate_serial()
            write_serial(serial)
            csr_path = normalize_csr(tmp_in.name, serial)

            cmd = [
                'openssl', 'ca', '-batch', '-config', CA_CNF,
                '-extensions', extension,
                '-days', str(validity_days()),
                '-notext',
                '-md', 'sha256',
                '-in', csr_path,
            ]

            override_path = None
            if profile == 'auth':
                san = extract_subject_alt_name(csr_path)
                if san:
                    override = build_auth_san_override(san)
                    fd, override_path = tempfile.mkstemp(suffix='.cnf')
                    with os.fdopen(fd, 'w') as fh:
                        fh.write(override)
                    cmd.extend(['-extfile', override_path])

            try:
                result = subprocess.run(
                    cmd, capture_output=True, text=True, cwd=CA_DIR,
                )
            finally:
                if override_path and os.path.exists(override_path):
                    os.unlink(override_path)

            if result.returncode != 0:
                print("ERROR: Certificate signing failed", file=sys.stderr)
                print(result.stderr, file=sys.stderr)
                sys.exit(1)

            # Newcerts file is named by the serial that was assigned.
            cert_path = os.path.join(CA_DIR, 'newcerts', f'{serial}.pem')
            if not os.path.exists(cert_path):
                # Fallback: parse "Serial Number:" line from openssl output.
                match = re.search(
                    r'Serial Number:\s*([0-9A-Fa-f]+)', result.stderr,
                )
                if match:
                    cert_path = os.path.join(
                        CA_DIR, 'newcerts', f'{match.group(1).upper()}.pem',
                    )
            with open(cert_path, 'r') as fh:
                sys.stdout.write(fh.read())
        finally:
            release_lock()
    finally:
        if os.path.exists(tmp_in.name):
            os.unlink(tmp_in.name)


if __name__ == '__main__':
    profile = sys.argv[1] if len(sys.argv) > 1 else 'auth'
    csr = sys.stdin.buffer.read()
    if not csr:
        print("ERROR: No CSR data provided on stdin", file=sys.stderr)
        sys.exit(1)
    sign(csr, profile)
