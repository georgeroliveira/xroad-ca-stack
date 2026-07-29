#!/usr/bin/env python3
"""
Certificate revocation script for X-Road CA.
Docker port of ansible/roles/xroad-ca/files/home/ca/CA/revoke.sh,
with an added CRL refresh so the OCSP responder picks the change up
without waiting for the periodic CRL updater.

Usage:
    revoke.py <serial|certfile> [--reason <code>]
    revoke.py --unhold <serial|certfile>

`certificateHold` is the one reversible reason: it suspends the
certificate and can be lifted with --unhold, which returns the index
entry to valid. Every other reason is permanent.
"""
import os
import subprocess
import sys
import time

CA_DIR = '/home/ca/CA'
CA_CNF = os.path.join(CA_DIR, 'CA.cnf')
LOCK_DIR = os.path.join(CA_DIR, 'lock')
CRL_PATH = os.path.join(CA_DIR, 'crl', 'ca.crl.pem')
INDEX_PATH = os.path.join(CA_DIR, 'index.txt')

# RFC 5280 reason codes, spelled the way `openssl ca -crl_reason`
# accepts them. removeFromCRL is deliberately absent: it only has
# meaning inside a delta CRL, and lifting a hold here goes through
# --unhold (openssl ca -valid) instead.
REASONS = (
    'unspecified',
    'keyCompromise',
    'CACompromise',
    'affiliationChanged',
    'superseded',
    'cessationOfOperation',
    'certificateHold',
)

HOLD = 'certificateHold'

# RFC 5280 5.3.1: "the reasonCode CRL entry extension SHOULD be absent
# instead of using the unspecified (0) reasonCode value". Omitting the
# flag also keeps the default path byte-identical to what this script
# did before reason codes existed.
DEFAULT_REASON = 'unspecified'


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


def normalize_reason(value):
    """Map a caller-supplied reason onto OpenSSL's exact spelling.

    Matching is case-insensitive so both the RFC 5280 ASN.1 name
    (``cACompromise``) and OpenSSL's (``CACompromise``) are accepted.
    """
    for canonical in REASONS:
        if value.lower() == canonical.lower():
            return canonical

    print(
        f"ERROR: Invalid reason '{value}'. Valid: {', '.join(REASONS)}",
        file=sys.stderr,
    )
    sys.exit(1)


def serial_candidates(arg):
    """Serial spellings to try: OpenSSL pads to an even digit count."""
    candidates = [arg]
    if len(arg) % 2 == 1:
        candidates.append('0' + arg)
    elif len(arg) > 1 and arg.startswith('0'):
        candidates.append(arg[1:])
    return candidates


def resolve_cert(arg):
    if os.path.isfile(arg):
        return arg

    # OpenSSL names files in newcerts/ with an even number of hex digits
    # ("0E.pem"). Accept the unpadded form as well so serials stored
    # before migration 002_normalize_serial_padding still resolve, and
    # so a hand-typed "E" works the same as "0E".
    candidates = serial_candidates(arg)

    for name in candidates:
        path = os.path.join(CA_DIR, 'newcerts', f'{name}.pem')
        if os.path.exists(path):
            return path

    tried = ', '.join(
        os.path.join(CA_DIR, 'newcerts', f'{name}.pem') for name in candidates
    )
    print(f"ERROR: Certificate file not found (tried: {tried})", file=sys.stderr)
    sys.exit(1)


def index_entry(arg):
    """Return (status, reason) for a serial from index.txt, or (None, None).

    index.txt is tab separated: status, expiry, revocation date with an
    optional ",reason" suffix, serial, filename, subject.
    """
    wanted = {name.upper() for name in serial_candidates(arg.upper())}
    try:
        with open(INDEX_PATH) as fh:
            rows = fh.readlines()
    except FileNotFoundError:
        return None, None

    for row in rows:
        fields = row.rstrip('\n').split('\t')
        if len(fields) < 4 or fields[3].upper() not in wanted:
            continue
        reason = None
        if ',' in fields[2]:
            reason = fields[2].split(',', 1)[1].strip() or None
        return fields[0], reason

    return None, None


def is_on_hold(arg):
    """True when the index shows this certificate suspended, not revoked."""
    status, reason = index_entry(arg)
    return status == 'R' and (reason or '').lower() == HOLD.lower()


def run_openssl(args, failure_message):
    """Run `openssl ca ...` in CA_DIR; exit(1) with stderr on failure."""
    result = subprocess.run(
        ['openssl', 'ca', '-config', CA_CNF, *args],
        capture_output=True, text=True, cwd=CA_DIR,
    )
    if result.returncode != 0:
        print(f"ERROR: {failure_message}", file=sys.stderr)
        print(result.stderr, file=sys.stderr)
        sys.exit(1)
    print(result.stderr, file=sys.stderr)


def regenerate_crl():
    """Refresh the CRL so OCSP and CRL consumers see the change at once."""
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


def revoke(arg, reason=DEFAULT_REASON):
    cert_file = resolve_cert(arg)

    acquire_lock()
    try:
        # A suspended certificate is already 'R' in the index, so openssl
        # refuses to revoke it again. Lift the hold first so the hold can
        # be escalated to a permanent reason in one operation, under one
        # lock — no window where the certificate reads as valid.
        if reason != HOLD and is_on_hold(arg):
            run_openssl(['-valid', cert_file], "Lifting the existing hold failed")

        args = ['-revoke', cert_file]
        if reason != DEFAULT_REASON:
            args.extend(['-crl_reason', reason])
        run_openssl(args, "Certificate revocation failed")

        regenerate_crl()
    finally:
        release_lock()


def unhold(arg):
    cert_file = resolve_cert(arg)

    acquire_lock()
    try:
        run_openssl(['-valid', cert_file], "Lifting the hold failed")
        regenerate_crl()
    finally:
        release_lock()


def parse_args(argv):
    """Return (mode, target, reason). Exits on malformed input."""
    args = list(argv)
    usage = (
        "Usage: revoke.py <serial|certfile> [--reason <code>]\n"
        "       revoke.py --unhold <serial|certfile>"
    )

    if '--unhold' in args:
        args.remove('--unhold')
        if len(args) != 1:
            print(usage, file=sys.stderr)
            sys.exit(1)
        return 'unhold', args[0], None

    reason = DEFAULT_REASON
    if '--reason' in args:
        idx = args.index('--reason')
        if idx + 1 >= len(args):
            print("ERROR: --reason needs a value", file=sys.stderr)
            sys.exit(1)
        reason = normalize_reason(args[idx + 1])
        del args[idx:idx + 2]

    if len(args) != 1:
        print(usage, file=sys.stderr)
        sys.exit(1)
    return 'revoke', args[0], reason


if __name__ == '__main__':
    mode, target, crl_reason = parse_args(sys.argv[1:])
    if mode == 'unhold':
        unhold(target)
    else:
        revoke(target, crl_reason)
