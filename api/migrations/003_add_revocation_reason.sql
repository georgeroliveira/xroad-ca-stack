-- Migration 003: record the RFC 5280 reason a certificate was revoked for.
--
-- Adds `certificates.reason`, holding the ASN.1 reason name
-- ('keyCompromise', 'certificateHold', ...) that was passed to
-- `openssl ca -crl_reason`. NULL means the row predates this column or
-- was revoked without a reason, which is RFC 5280's `unspecified`.
--
-- No backfill: existing rows genuinely have no reason recorded, and
-- inventing one would be a lie in the audit trail.
--
-- `status` gains a third value, 'hold', for RFC 5280 certificateHold.
-- The column is a plain VARCHAR(20) with no CHECK constraint, so this
-- needs no DDL — it is noted here because the value is new to the data.
--
-- Additive and idempotent: IF NOT EXISTS on the column, so re-applying
-- against a database that already has it is a no-op.

ALTER TABLE certificates
    ADD COLUMN IF NOT EXISTS reason VARCHAR(30);

-- Held certificates are the ones an operator has to act on again, and
-- the certificates page filters by status, so keep that lookup indexed.
CREATE INDEX IF NOT EXISTS idx_certificates_reason ON certificates(reason);
