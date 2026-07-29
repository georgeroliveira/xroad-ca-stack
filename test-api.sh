#!/bin/bash
# Test script for X-Road CA API
#
# LIVE smoke test: needs the stack up and API_KEY set. It is not the
# pytest suite — run `pytest` from api/ for that.

set -e

API_KEY="${API_KEY:-YOUR-API-KEY-HERE}"
BASE_URL="${BASE_URL:-http://localhost:8888}"
# Must match CERT_VALIDITY_DAYS in the environment the stack runs with.
EXPECTED_VALIDITY_DAYS="${CERT_VALIDITY_DAYS:-1095}"

TOTAL=11

fail() {
  echo "✗ $1" >&2
  exit 1
}

assert_eq() {
  # assert_eq <actual> <expected> <what>
  [ "$1" = "$2" ] || fail "$3: expected '$2', got '$1'"
}

api() {
  # api <method> <path> [curl args...]
  local method="$1" path="$2"; shift 2
  curl -s -X "$method" -H "X-API-Key: ${API_KEY}" "$@" "${BASE_URL}${path}"
}

# Print the CRL entry block for one serial, so a caller can grep it for a
# reason code without matching another certificate's entry by accident.
crl_entry_for() {
  curl -f -s "${BASE_URL}/crl/ca.crl.pem" -o /tmp/ca.crl.pem
  openssl crl -in /tmp/ca.crl.pem -text -noout \
    | awk -v want="Serial Number: $1" '
        index($0, want)          { found = 1; next }
        found && /Serial Number:/ { found = 0 }
        found                     { print }
      '
}

# "good" / "revoked" as reported by the OCSP responder. Verification of
# the response signature is not the point here, so its result is ignored.
ocsp_status_for() {
  openssl ocsp \
    -issuer /tmp/ca.cert.pem \
    -cert "$1" \
    -url "${BASE_URL}/ocsp" \
    -resp_text 2>/dev/null \
    | sed -n 's/^\s*Cert Status: //p' \
    | head -1
}

echo "=== X-Road CA API Test Suite ==="
echo ""

# Test 1: Health check
echo "[1/${TOTAL}] Testing health endpoint..."
curl -f -s "${BASE_URL}/health" | jq .
echo "✓ Health check passed"
echo ""

# Test 2: Generate CSR
echo "[2/${TOTAL}] Generating test CSR..."
openssl req -new -newkey rsa:2048 -nodes \
  -keyout /tmp/test.key \
  -out /tmp/test.csr \
  -subj "/C=FI/O=Test Organization/CN=test.example.com" \
  2>/dev/null
echo "✓ CSR generated"
echo ""

# Test 3: Sign auth certificate
echo "[3/${TOTAL}] Signing auth certificate..."
SIGN_RESPONSE=$(curl -s -X POST \
  -H "X-API-Key: ${API_KEY}" \
  -F "csr=@/tmp/test.csr" \
  -F "profile=auth" \
  "${BASE_URL}/api/v1/sign")

echo "$SIGN_RESPONSE" | jq .
SERIAL=$(echo "$SIGN_RESPONSE" | jq -r '.serial')
echo "✓ Auth certificate signed: ${SERIAL}"
echo ""

# Test 4: Sign sign certificate
echo "[4/${TOTAL}] Signing sign certificate..."
SIGN_RESPONSE_2=$(curl -s -X POST \
  -H "X-API-Key: ${API_KEY}" \
  -F "csr=@/tmp/test.csr" \
  -F "profile=sign" \
  "${BASE_URL}/api/v1/sign")

echo "$SIGN_RESPONSE_2" | jq .
SERIAL_2=$(echo "$SIGN_RESPONSE_2" | jq -r '.serial')
echo "✓ Sign certificate signed: ${SERIAL_2}"
echo ""

# Test 5: List certificates
echo "[5/${TOTAL}] Listing certificates..."
api GET "/api/v1/certificates?limit=5" | jq .
echo "✓ Certificate list retrieved"
echo ""

# Test 6: Get certificate details
echo "[6/${TOTAL}] Getting certificate details..."
api GET "/api/v1/certificate/${SERIAL}" | jq .
echo "✓ Certificate details retrieved"
echo ""

# Test 7: Get statistics
echo "[7/${TOTAL}] Getting statistics..."
api GET "/api/v1/stats" | jq .
echo "✓ Statistics retrieved"
echo ""

# Test 8: Serials are random, not sequential
echo "[8/${TOTAL}] Checking serial entropy..."
SERIAL_LEN=${#SERIAL}
[ "$SERIAL_LEN" -ge 16 ] \
  || fail "serial ${SERIAL} is ${SERIAL_LEN} hex digits, want >= 16 (64 bits)"
[ $((SERIAL_LEN % 2)) -eq 0 ] \
  || fail "serial ${SERIAL} has an odd digit count; OpenSSL pads to even"
[ "$SERIAL" != "$SERIAL_2" ] || fail "two signatures produced the same serial"
echo "✓ Serial is ${SERIAL_LEN} hex digits (~$((SERIAL_LEN * 4)) bits), non-sequential"
echo ""

# Test 9: Issued validity matches CERT_VALIDITY_DAYS
echo "[9/${TOTAL}] Checking certificate validity window..."
echo "$SIGN_RESPONSE" | jq -r '.certificate' > /tmp/test_cert.pem
NOT_BEFORE=$(openssl x509 -in /tmp/test_cert.pem -noout -startdate | cut -d= -f2)
NOT_AFTER=$(openssl x509 -in /tmp/test_cert.pem -noout -enddate | cut -d= -f2)
DAYS=$(( ( $(date -d "$NOT_AFTER" +%s) - $(date -d "$NOT_BEFORE" +%s) ) / 86400 ))
# Allow a day of slack for leap days and rounding at the boundary.
DELTA=$(( DAYS - EXPECTED_VALIDITY_DAYS ))
[ "${DELTA#-}" -le 1 ] \
  || fail "validity is ${DAYS} days, want ${EXPECTED_VALIDITY_DAYS}"
echo "✓ Validity is ${DAYS} days (expected ${EXPECTED_VALIDITY_DAYS})"
echo ""

# Test 10: Revoke with a reason code, and see it in the CRL
echo "[10/${TOTAL}] Revoking with reason keyCompromise..."
REVOKE_RESPONSE=$(api POST "/api/v1/revoke/${SERIAL_2}" \
  -H "Content-Type: application/json" \
  -d '{"reason":"keyCompromise"}')
echo "$REVOKE_RESPONSE" | jq .
assert_eq "$(echo "$REVOKE_RESPONSE" | jq -r '.status')" "revoked" "revoke status"
assert_eq "$(echo "$REVOKE_RESPONSE" | jq -r '.reason')" "keyCompromise" "revoke reason"

crl_entry_for "$SERIAL_2" | grep -qi "Key Compromise" \
  || fail "CRL entry for ${SERIAL_2} does not carry the Key Compromise reason"
echo "✓ Revoked with reason, and the CRL shows it"
echo ""

# Test 11: Hold, then unhold, watching OCSP follow along
echo "[11/${TOTAL}] Holding and unholding ${SERIAL}..."
curl -f -s "${BASE_URL}/certs/ca.cert.pem" > /tmp/ca.cert.pem

assert_eq "$(ocsp_status_for /tmp/test_cert.pem)" "good" "OCSP before hold"

HOLD_RESPONSE=$(api POST "/api/v1/revoke/${SERIAL}" \
  -H "Content-Type: application/json" \
  -d '{"reason":"certificateHold"}')
echo "$HOLD_RESPONSE" | jq .
assert_eq "$(echo "$HOLD_RESPONSE" | jq -r '.status')" "hold" "hold status"
assert_eq "$(ocsp_status_for /tmp/test_cert.pem)" "revoked" "OCSP while held"
crl_entry_for "$SERIAL" | grep -qi "Certificate Hold" \
  || fail "CRL entry for ${SERIAL} does not carry the Certificate Hold reason"

UNHOLD_RESPONSE=$(api POST "/api/v1/unhold/${SERIAL}")
echo "$UNHOLD_RESPONSE" | jq .
assert_eq "$(echo "$UNHOLD_RESPONSE" | jq -r '.status')" "valid" "unhold status"
assert_eq "$(ocsp_status_for /tmp/test_cert.pem)" "good" "OCSP after unhold"
echo "✓ Hold → OCSP revoked → unhold → OCSP good"
echo ""

# Cleanup
rm -f /tmp/test.key /tmp/test.csr /tmp/test_cert.pem /tmp/ca.cert.pem /tmp/ca.crl.pem

echo "=== All Tests Passed ==="
