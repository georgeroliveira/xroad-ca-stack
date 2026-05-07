#!/bin/bash
# X-Road CA initializer - Docker port of official Ansible template.
# Source: ansible/roles/xroad-ca/templates/init.sh

if [ -f .init ]; then
    echo "Already initialized? Remove .init to reset"
    exit 0
fi

# DN parameters (defaults match ansible/roles/xroad-ca/defaults/main.yml).
: "${DN_CA_O:?DN_CA_O is required - set in .env}"
: "${DN_CA_CN:?DN_CA_CN is required - set in .env}"
DN_OCSP_O="${DN_OCSP_O:-${DN_CA_O}}"
: "${DN_OCSP_CN:?DN_OCSP_CN is required - set in .env}"
DN_TSA_O="${DN_TSA_O:-${DN_CA_O}}"
: "${DN_TSA_CN:?DN_TSA_CN is required - set in .env}"

cd /home/ca/CA

if [ ! -f CA.cnf ]; then
    echo "ERROR: /home/ca/CA/CA.cnf is missing (must be provided via image)" >&2
    exit 1
fi

echo "=== Initializing X-Road CA ($DN_CA_CN) ==="

# NOTE: private/, certs/, newcerts/, crl/ are Docker named-volume mount
# points and CANNOT be removed (rm -rf would fail with "Device or
# resource busy"). Clean their contents instead and ensure they exist.
mkdir -p private certs newcerts crl csr
rm -rf private/* certs/* newcerts/* crl/* csr/* 2>/dev/null || true
rm -f index.* serial crlnumber
echo 01 > serial
echo 01 > crlnumber
chmod 0664 serial crlnumber
chmod 700 private
touch index.txt index.txt.attr
chmod 0664 index.txt

set -e

echo "1. Generating CA Certificate"
openssl genrsa -out private/ca.key.pem 4096
chmod g+r private/ca.key.pem
openssl req -batch -config CA.cnf \
    -subj "/O=${DN_CA_O}/CN=${DN_CA_CN}" \
    -key private/ca.key.pem \
    -new -x509 -days 7300 -sha256 \
    -extensions v3_ca \
    -out certs/ca.cert.pem

echo "2. Generating OCSP Certificate for CA"
openssl genrsa -out private/ocsp.key.pem 4096
chmod g+r private/ocsp.key.pem
openssl req -batch -config CA.cnf \
    -subj "/O=${DN_OCSP_O}/CN=${DN_OCSP_CN}" \
    -key private/ocsp.key.pem \
    -new -sha256 \
    -out csr/ocsp.csr.pem
openssl ca -batch -config CA.cnf -name CA_default \
    -extensions ocsp \
    -days 7300 -notext -md sha256 \
    -in csr/ocsp.csr.pem \
    -out certs/ocsp.cert.pem

echo "3. Generating TSA Certificate"
openssl genrsa -out private/tsa.key.pem 4096
chmod g+r private/tsa.key.pem
openssl req -batch -config CA.cnf \
    -subj "/O=${DN_TSA_O}/CN=${DN_TSA_CN}" \
    -key private/tsa.key.pem \
    -new -sha256 \
    -out csr/tsa.csr.pem
openssl ca -batch -config CA.cnf -name CA_default \
    -extensions tsa_ext \
    -days 7300 -notext -md sha256 \
    -in csr/tsa.csr.pem \
    -out certs/tsa.cert.pem

echo "4. Generating initial CRL"
openssl ca -batch -config CA.cnf -gencrl -out crl/ca.crl.pem

touch .init
echo "=== CA Initialization Complete ==="
echo "CA Certificate:   /home/ca/CA/certs/ca.cert.pem"
echo "OCSP Certificate: /home/ca/CA/certs/ocsp.cert.pem"
echo "TSA Certificate:  /home/ca/CA/certs/tsa.cert.pem"
echo "CRL:              /home/ca/CA/crl/ca.crl.pem"
exit 0
