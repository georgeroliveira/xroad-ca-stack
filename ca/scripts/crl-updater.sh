#!/bin/bash
# CRL Updater - runs every hour to regenerate CRL

set -e

echo "=== CRL Updater Started at $(date) ==="

while true; do
    cd /home/ca/CA
    
    # Generate new CRL
    openssl ca -config CA.cnf -gencrl -out crl/ca.crl.pem
    
    # Log
    echo "[$(date)] CRL regenerated" >> /var/log/ca/crl-updater.log
    
    # Wait 1 hour
    sleep 3600
done
