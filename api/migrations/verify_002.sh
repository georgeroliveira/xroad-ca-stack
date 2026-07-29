#!/bin/bash
# Verify migration 002 against production-shaped data.
#
# Runs the REAL 002_normalize_serial_padding.sql (not a copy) inside a
# throwaway schema, in a transaction that is always rolled back, so it is
# safe to point at a live ca-db. Nothing outside migration_002_check is
# touched and nothing is committed.
#
#   ./api/migrations/verify_002.sh
#   PSQL="docker compose exec -T ca-db psql -U ca_user -d ca_db" ./api/migrations/verify_002.sh
#
# Phase 1 seeds the 15 serials the GDF CA actually issued before the
# padding fix (1..F, stored unpadded by the old serial_to_hex) and checks
# they all become 01..0F, in certificates and audit_log alike, and that a
# second application is a no-op.
#
# Phase 2 feeds it data designed to break it: a padded/unpadded pair that
# would collide on the UNIQUE index, a non-hex serial, and serials that
# are already even. None of them may change.

set -euo pipefail

MIGRATION="$(dirname "$0")/002_normalize_serial_padding.sql"
PSQL="${PSQL:-docker compose exec -T ca-db psql -U ca_user -d ca_db}"

[ -f "$MIGRATION" ] || { echo "✗ migration not found: $MIGRATION" >&2; exit 1; }

# The 001 schema, in an isolated namespace the migration will resolve to
# via search_path.
schema_sql() {
  cat <<'SQL'
BEGIN;
DROP SCHEMA IF EXISTS migration_002_check CASCADE;
CREATE SCHEMA migration_002_check;
SET search_path = migration_002_check;

CREATE TABLE certificates (
    id           SERIAL PRIMARY KEY,
    serial       VARCHAR(255) UNIQUE NOT NULL,
    profile      VARCHAR(10)  NOT NULL,
    status       VARCHAR(20)  NOT NULL DEFAULT 'valid',
    subject_dn   TEXT,
    issued_at    TIMESTAMP    NOT NULL DEFAULT NOW(),
    revoked_at   TIMESTAMP,
    not_before   TIMESTAMP,
    not_after    TIMESTAMP,
    requester_ip VARCHAR(45)
);

CREATE TABLE audit_log (
    id         SERIAL PRIMARY KEY,
    timestamp  TIMESTAMP    NOT NULL DEFAULT NOW(),
    event_type VARCHAR(50)  NOT NULL,
    serial     VARCHAR(255),
    details    JSONB
);
SQL
}

run_phase() {
  # run_phase <name> <seed-sql> <assert-sql>
  local name="$1" seed="$2" asserts="$3"
  echo "--- $name"
  {
    schema_sql
    echo "$seed"
    cat "$MIGRATION"
    echo "$asserts"
    echo "ROLLBACK;"
  } | $PSQL -v ON_ERROR_STOP=1 --quiet
  echo "✓ $name"
}

# --------------------------------------------------------------------------- #
#  Phase 1 — the 15 serials that are actually in production                   #
# --------------------------------------------------------------------------- #

PHASE1_SEED=$(cat <<'SQL'
INSERT INTO certificates (serial, profile)
SELECT to_hex(n), CASE WHEN n % 2 = 0 THEN 'auth' ELSE 'sign' END
  FROM generate_series(1, 15) AS n;
-- to_hex() is lowercase; the old serial_to_hex emitted uppercase.
UPDATE certificates SET serial = upper(serial);

INSERT INTO audit_log (event_type, serial)
SELECT 'cert_signed', serial FROM certificates;
SQL
)

PHASE1_ASSERTS=$(cat <<'SQL'
DO $$
DECLARE
    remaining INT;
    padded    INT;
    audit_bad INT;
BEGIN
    SELECT count(*) INTO remaining
      FROM certificates WHERE length(serial) % 2 = 1;
    IF remaining <> 0 THEN
        RAISE EXCEPTION 'still % odd-length serials in certificates', remaining;
    END IF;

    SELECT count(*) INTO padded
      FROM certificates
     WHERE serial IN ('01','02','03','04','05','06','07','08',
                      '09','0A','0B','0C','0D','0E','0F');
    IF padded <> 15 THEN
        RAISE EXCEPTION 'expected 15 serials in 01..0F, found %', padded;
    END IF;

    SELECT count(*) INTO audit_bad
      FROM audit_log WHERE length(serial) % 2 = 1;
    IF audit_bad <> 0 THEN
        RAISE EXCEPTION 'still % odd-length serials in audit_log', audit_bad;
    END IF;

    -- The certificate detail page filters the trail by serial; the two
    -- tables have to agree or the history panel goes blank.
    IF EXISTS (
        SELECT 1 FROM certificates c
         WHERE NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.serial = c.serial)
    ) THEN
        RAISE EXCEPTION 'audit_log serials no longer match certificates';
    END IF;
END $$;

-- Idempotency: applying it again must not move anything.
CREATE TEMP TABLE before_second AS SELECT serial FROM certificates ORDER BY id;
SQL
)

PHASE1_IDEMPOTENCE=$(cat <<'SQL'
DO $$
BEGIN
    IF EXISTS (
        SELECT serial FROM certificates ORDER BY id
        EXCEPT ALL
        SELECT serial FROM before_second
    ) THEN
        RAISE EXCEPTION 'second application of migration 002 changed rows';
    END IF;
END $$;
SQL
)

echo "=== Verifying migration 002 ==="
echo "--- Phase 1: the 15 production serials (01..0F, unpadded)"
{
  schema_sql
  echo "$PHASE1_SEED"
  cat "$MIGRATION"
  echo "$PHASE1_ASSERTS"
  cat "$MIGRATION"          # apply a second time
  echo "$PHASE1_IDEMPOTENCE"
  echo "ROLLBACK;"
} | $PSQL -v ON_ERROR_STOP=1 --quiet
echo "✓ Phase 1: 15 serials padded in certificates and audit_log; re-run is a no-op"

# --------------------------------------------------------------------------- #
#  Phase 2 — data designed to break it                                        #
# --------------------------------------------------------------------------- #

PHASE2_SEED=$(cat <<'SQL'
INSERT INTO certificates (serial, profile) VALUES
    ('7',      'auth'),   -- would collide with the row below
    ('07',     'auth'),   -- already padded, occupies the target name
    ('1A2B3C', 'sign'),   -- already even, must not be touched
    ('FF',     'sign'),   -- already even
    ('ZZZ',    'auth');   -- not hex, must not be touched
SQL
)

PHASE2_ASSERTS=$(cat <<'SQL'
DO $$
BEGIN
    -- The colliding row is skipped rather than aborting the migration.
    IF NOT EXISTS (SELECT 1 FROM certificates WHERE serial = '7') THEN
        RAISE EXCEPTION 'colliding serial 7 was rewritten over existing 07';
    END IF;
    IF (SELECT count(*) FROM certificates WHERE serial = '07') <> 1 THEN
        RAISE EXCEPTION 'serial 07 is no longer unique';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM certificates WHERE serial = 'ZZZ') THEN
        RAISE EXCEPTION 'non-hex serial ZZZ was modified';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM certificates WHERE serial = '1A2B3C') THEN
        RAISE EXCEPTION 'even-length serial 1A2B3C was modified';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM certificates WHERE serial = 'FF') THEN
        RAISE EXCEPTION 'even-length serial FF was modified';
    END IF;
END $$;
SQL
)

run_phase "Phase 2: collision, non-hex and already-even serials" \
          "$PHASE2_SEED" "$PHASE2_ASSERTS"

echo ""
echo "=== Migration 002 verified (nothing committed) ==="
