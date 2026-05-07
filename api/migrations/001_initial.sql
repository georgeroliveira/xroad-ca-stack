-- Migration 001: initial schema for the X-Road CA API.
--
-- Creates the certificates and audit_log tables along with their
-- indexes. Idempotent — every CREATE uses IF NOT EXISTS so re-running
-- the migration on an existing DB is harmless (the migration runner
-- prevents that anyway, but defence in depth is cheap).

CREATE TABLE IF NOT EXISTS certificates (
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

CREATE INDEX IF NOT EXISTS idx_certificates_serial    ON certificates(serial);
CREATE INDEX IF NOT EXISTS idx_certificates_status    ON certificates(status);
CREATE INDEX IF NOT EXISTS idx_certificates_issued_at ON certificates(issued_at);
CREATE INDEX IF NOT EXISTS idx_certificates_profile   ON certificates(profile);

CREATE TABLE IF NOT EXISTS audit_log (
    id         SERIAL PRIMARY KEY,
    timestamp  TIMESTAMP    NOT NULL DEFAULT NOW(),
    event_type VARCHAR(50)  NOT NULL,
    serial     VARCHAR(255),
    details    JSONB
);

CREATE INDEX IF NOT EXISTS idx_audit_log_timestamp  ON audit_log(timestamp);
CREATE INDEX IF NOT EXISTS idx_audit_log_event_type ON audit_log(event_type);
CREATE INDEX IF NOT EXISTS idx_audit_log_serial     ON audit_log(serial);
