#!/bin/bash
# Test script for X-Road CA API

set -e

API_KEY="${API_KEY:-ChangeThisSecureApiKey456!}"
BASE_URL="${BASE_URL:-http://localhost:8888}"

echo "=== X-Road CA API Test Suite ==="
echo ""

# Test 1: Health check
echo "[1/7] Testing health endpoint..."
curl -f -s "${BASE_URL}/health" | jq .
echo "✓ Health check passed"
echo ""

# Test 2: Generate CSR
echo "[2/7] Generating test CSR..."
openssl req -new -newkey rsa:2048 -nodes \
  -keyout /tmp/test.key \
  -out /tmp/test.csr \
  -subj "/C=FI/O=Test Organization/CN=test.example.com" \
  2>/dev/null
echo "✓ CSR generated"
echo ""

# Test 3: Sign auth certificate
echo "[3/7] Signing auth certificate..."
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
echo "[4/7] Signing sign certificate..."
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
echo "[5/7] Listing certificates..."
curl -s -H "X-API-Key: ${API_KEY}" \
  "${BASE_URL}/api/v1/certificates?limit=5" | jq .
echo "✓ Certificate list retrieved"
echo ""

# Test 6: Get certificate details
echo "[6/7] Getting certificate details..."
curl -s -H "X-API-Key: ${API_KEY}" \
  "${BASE_URL}/api/v1/certificate/${SERIAL}" | jq .
echo "✓ Certificate details retrieved"
echo ""

# Test 7: Get statistics
echo "[7/7] Getting statistics..."
curl -s -H "X-API-Key: ${API_KEY}" \
  "${BASE_URL}/api/v1/stats" | jq .
echo "✓ Statistics retrieved"
echo ""

# Optional: Test OCSP
echo "[BONUS] Testing OCSP..."
echo "$SIGN_RESPONSE" | jq -r '.certificate' > /tmp/test_cert.pem
curl -f -s "${BASE_URL}/certs/ca.cert.pem" > /tmp/ca.cert.pem

openssl ocsp \
  -issuer /tmp/ca.cert.pem \
  -cert /tmp/test_cert.pem \
  -url ${BASE_URL}/ocsp \
  -resp_text | head -20
echo "✓ OCSP verification completed"
echo ""

# Cleanup
rm -f /tmp/test.key /tmp/test.csr /tmp/test_cert.pem /tmp/ca.cert.pem

echo "=== All Tests Passed ==="
