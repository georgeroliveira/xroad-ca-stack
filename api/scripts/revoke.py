#!/usr/bin/env python3
"""
Certificate revocation script for X-Road CA.
Docker port of ansible/roles/xroad-ca/files/home/ca/CA/revoke.sh,
with an added CRL refresh so the OCSP responder picks the change up
without waiting for the periodic CRL updater.
"""
import os
import subprocess
import sys
import time

CA_DIR = '/home/ca/CA'
CA_CNF = os.path.join(CA_DIR, 'CA.cnf')
LOCK_DIR = os.path.join(CA_DIR, 'lock')
CRL_PATH = os.path.join(CA_DIR, 'crl', 'ca.crl.pem')


def acquire_lock(timeout=30):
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


def resolve_cert(arg):
    if os.path.isfile(arg):
        return arg

    # OpenSSL names files in newcerts/ with an even number of hex digits
    # ("0E.pem"). Accept the unpadded form as well so serials stored
    # before migration 002_normalize_serial_padding still resolve, and
    # so a hand-typed "E" works the same as "0E".
    candidates = [arg]
    if len(arg) % 2 == 1:
        candidates.append('0' + arg)
    elif len(arg) > 1 and arg.startswith('0'):
        candidates.append(arg[1:])

    for name in candidates:
        path = os.path.join(CA_DIR, 'newcerts', f'{name}.pem')
        if os.path.exists(path):
            return path

    tried = ', '.join(
        os.path.join(CA_DIR, 'newcerts', f'{name}.pem') for name in candidates
    )
    print(f"ERROR: Certificate file not found (tried: {tried})", file=sys.stderr)
    sys.exit(1)


def revoke(arg):
    cert_file = resolve_cert(arg)

    acquire_lock()
    try:
        result = subprocess.run(
            ['openssl', 'ca', '-config', CA_CNF, '-revoke', cert_file],
            capture_output=True, text=True, cwd=CA_DIR,
        )
        if result.returncode != 0:
            print("ERROR: Certificate revocation failed", file=sys.stderr)
            print(result.stderr, file=sys.stderr)
            sys.exit(1)
        print(result.stderr, file=sys.stderr)

        crl = subprocess.run(
            ['openssl', 'ca', '-batch', '-config', CA_CNF,
             '-gencrl', '-out', CRL_PATH],
            capture_output=True, text=True, cwd=CA_DIR,
        )
        if crl.returncode != 0:
            print("WARNING: CRL update failed", file=sys.stderr)
            print(crl.stderr, file=sys.stderr)
        else:
            print("CRL updated successfully", file=sys.stderr)
    finally:
        release_lock()


if __name__ == '__main__':
    if len(sys.argv) < 2:
        print("Usage: revoke.py <serial_number|cert_file>", file=sys.stderr)
        sys.exit(1)
    revoke(sys.argv[1])
