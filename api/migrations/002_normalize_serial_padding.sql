-- Migration 002: normalize stored serials to OpenSSL's even-digit form.
--
-- Background
-- ----------
-- `serial_to_hex()` used to be a bare `format(int, "X")`, which emits an
-- odd number of digits for values below 0x10 (serial 14 -> "E"). OpenSSL
-- always writes an even number of uppercase hex digits, so the same
-- certificate lives on disk as `newcerts/0E.pem` and appears in
-- `index.txt` as `0E`. Every lookup that maps a stored serial back to a
-- file therefore missed: revocation failed and GET /api/v1/certificate/
-- returned a null PEM.
--
-- `serial_to_hex()` now pads. This migration brings rows written before
-- that fix into the same shape.
--
-- Scope
-- -----
-- `audit_log.serial` is normalized too. It is a free-form column (no
-- FK), but the certificate detail page filters the trail with
-- `GET /api/v1/audit-log?serial=<serial>` using the padded value, so
-- leaving it alone would blank the history panel of every certificate
-- issued before the fix. This rewrites the *format* of an identifier,
-- not the recorded facts.
--
-- Safety
-- ------
-- * Idempotent — after it runs no odd-length serial remains, so a second
--   application matches zero rows. (The runner records the version in
--   `schema_migrations` and will not re-run it anyway.)
-- * Defensive — only rows whose serial has an ODD number of characters
--   AND is pure hexadecimal are touched; anything hand-inserted in a
--   different format is left untouched.
-- * `certificates.serial` carries a UNIQUE constraint, so the update
--   skips any row whose padded form is already taken rather than
--   aborting the transaction.

UPDATE certificates
   SET serial = '0' || serial
 WHERE mod(length(serial), 2) = 1
   AND serial ~ '^[0-9A-Fa-f]+$'
   AND NOT EXISTS (
       SELECT 1
         FROM certificates AS existing
        WHERE existing.serial = '0' || certificates.serial
   );

UPDATE audit_log
   SET serial = '0' || serial
 WHERE serial IS NOT NULL
   AND mod(length(serial), 2) = 1
   AND serial ~ '^[0-9A-Fa-f]+$';
