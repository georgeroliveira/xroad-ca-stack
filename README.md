# X-Road CA Docker Stack

Production-grade OpenSSL-based Certificate Authority for X-Road with Docker Compose.

## Features

- **OpenSSL-based CA** with auth/sign certificate profiles
- **REST API** for certificate operations
- **OCSP Responder** for certificate status checking
- **TSA (Time Stamping Authority)** for RFC 3161 timestamping
- **ACME Server** for automated certificate issuance
- **PostgreSQL backend** for certificate tracking and audit logs
- **Prometheus metrics** and Grafana dashboards
- **Automated CRL updates** (hourly)
- **Automated backups** (daily)
- **Structured JSON logging** for audit trail

## Architecture

```
┌─────────────┐
│   Nginx     │ :8888, :8899, :8887
└──────┬──────┘
       │
       ├───► CA API (REST)
       ├───► OCSP Responder
       ├───► TSA Server
       └───► ACME Server
              │
              ├───► CA Core (OpenSSL)
              │
              └───► PostgreSQL
```

## Quick Start

### 1. Configure Environment

Edit `.env` file and change default passwords:

```bash
DB_PASSWORD=your_secure_password
API_KEY=your_secure_api_key
GRAFANA_PASSWORD=your_grafana_password
```

### 2. Start Stack

```bash
docker-compose up -d
```

Wait for initialization (check logs):

```bash
docker-compose logs -f ca
```

Look for: `=== CA Initialization Complete ===`

### 3. Verify Services

```bash
# Check health
curl http://localhost:8888/health

# Check OCSP
curl http://localhost:8888/ocsp

# Check TSA
curl http://localhost:8899/health

# Check ACME directory
curl http://localhost:8887/directory
```

## API Usage

### Sign Certificate

```bash
# Generate CSR first
openssl req -new -newkey rsa:2048 -nodes \
  -keyout test.key \
  -out test.csr \
  -subj "/C=FI/O=Test Org/CN=test.example.com"

# Sign with auth profile
curl -X POST \
  -H "X-API-Key: your_secure_api_key" \
  -F "csr=@test.csr" \
  -F "profile=auth" \
  http://localhost:8888/api/v1/sign

# Sign with sign profile
curl -X POST \
  -H "X-API-Key: your_secure_api_key" \
  -F "csr=@test.csr" \
  -F "profile=sign" \
  http://localhost:8888/api/v1/sign
```

### List Certificates

```bash
curl -H "X-API-Key: your_secure_api_key" \
  http://localhost:8888/api/v1/certificates

# Filter by status
curl -H "X-API-Key: your_secure_api_key" \
  "http://localhost:8888/api/v1/certificates?status=valid"

# Filter by profile
curl -H "X-API-Key: your_secure_api_key" \
  "http://localhost:8888/api/v1/certificates?profile=auth"
```

### Revoke Certificate

```bash
curl -X POST \
  -H "X-API-Key: your_secure_api_key" \
  http://localhost:8888/api/v1/revoke/SERIAL_NUMBER
```

### Get Certificate Details

```bash
curl -H "X-API-Key: your_secure_api_key" \
  http://localhost:8888/api/v1/certificate/SERIAL_NUMBER
```

### Statistics

```bash
curl -H "X-API-Key: your_secure_api_key" \
  http://localhost:8888/api/v1/stats
```

## Download CA Certificates

```bash
# CA Certificate
curl http://localhost:8888/certs/ca.cert.pem -o ca.cert.pem

# OCSP Certificate
curl http://localhost:8888/certs/ocsp.cert.pem -o ocsp.cert.pem

# TSA Certificate
curl http://localhost:8888/certs/tsa.cert.pem -o tsa.cert.pem

# CRL
curl http://localhost:8888/crl/ca.crl.pem -o ca.crl.pem
```

## OCSP Verification

```bash
# Check certificate status
openssl ocsp \
  -issuer ca.cert.pem \
  -cert your_cert.pem \
  -url http://localhost:8888/ocsp \
  -resp_text
```

## Monitoring

### Prometheus

Access: `http://localhost:9090`

Available metrics:
- `ca_certificates_signed_total{profile}` - Total certs signed by profile
- `ca_certificates_revoked_total` - Total certs revoked
- `ca_sign_duration_seconds` - Signing duration histogram
- `ca_api_requests_total{endpoint,method,status}` - API request counter

### Grafana

Access: `http://localhost:3000`
- Username: `admin`
- Password: (from `.env` GRAFANA_PASSWORD)

Pre-configured dashboard shows:
- Total certificates signed/revoked
- API request rate
- Signing duration trends

## Backup & Recovery

### Automatic Backups

Backups run daily at midnight and are stored in `./backups/` directory.

Retention: Last 30 days

### Manual Backup

```bash
docker-compose exec backup sh -c \
  "tar czf /backups/manual-$(date +%Y%m%d).tar.gz /data/private /data/certs /data/db"
```

### Restore from Backup

```bash
# Stop services
docker-compose down

# Extract backup
tar xzf backups/ca-backup-YYYYMMDD_HHMMSS.tar.gz

# Copy data to volumes
docker volume create xroad-ca-docker_ca-private
docker volume create xroad-ca-docker_ca-certs
docker volume create xroad-ca-docker_ca-db-data

# Mount and copy data (adjust paths)
# ... manual volume restoration steps ...

# Start services
docker-compose up -d
```

## Logs

### View Logs

```bash
# All services
docker-compose logs -f

# Specific service
docker-compose logs -f ca-api
docker-compose logs -f ocsp
docker-compose logs -f tsa

# Audit log (JSON format)
docker-compose exec ca-api tail -f /var/log/ca/audit.jsonl
```

### Log Files

- `/var/log/ca/audit.jsonl` - Structured audit log (JSON Lines)
- `/var/log/ca/ocsp.log` - OCSP requests
- `/var/log/ca/tsa.log` - TSA requests
- `/var/log/ca/acme.log` - ACME requests
- `/var/log/ca/crl-updater.log` - CRL update events

## X-Road Integration

### Configure Central Server

1. Import CA certificate:
   ```bash
   curl http://localhost:8888/certs/ca.cert.pem
   ```

2. Configure OCSP:
   - URL: `http://your-ca-server:8888/ocsp`

3. Configure TSA:
   - URL: `http://your-ca-server:8899`

4. For ACME:
   - URL: `http://your-ca-server:8887`
   - Certificate profile: Use `ee.ria.xroad.common.certificateprofile.impl.FiVRKCertificateProfileInfoProvider`

### Sign Security Server Certificates

Use the API endpoints or web interface to sign auth/sign certificates for security servers.

## Security Considerations

**THIS IS A TEST CA - NOT FOR PRODUCTION USE**

For production-grade PKI:
- Use HSM for private key storage
- Implement proper access controls
- Enable audit logging to SIEM
- Use certificate pinning
- Implement proper key rotation
- Consider EJBCA Enterprise or similar solution

## Customization

### DN Parameters

Edit `.env` to customize Distinguished Names:

```bash
DN_CA_O=Your Organization
DN_CA_CN=Your CA CN
DN_OCSP_O=Your Organization
DN_OCSP_CN=Your OCSP CN
DN_TSA_O=Your Organization
DN_TSA_CN=Your TSA CN
```

Restart services:

```bash
docker-compose down
docker-compose up -d
```

### Certificate Validity

Edit `ca/init.sh` and change `default_days`:

```bash
default_days = 7300  # 20 years (change as needed)
```

### CRL Update Interval

Edit `ca/scripts/crl-updater.sh`:

```bash
sleep 3600  # 1 hour (change as needed)
```

## Troubleshooting

### CA not initializing

```bash
docker-compose logs ca
```

Check for OpenSSL errors or missing environment variables.

### API not responding

```bash
docker-compose logs ca-api
curl http://localhost:8888/health
```

Verify API_KEY is set correctly in `.env`.

### OCSP failures

```bash
docker-compose logs ocsp
```

Ensure CA certificates are properly mounted.

### Database connection errors

```bash
docker-compose logs ca-db
```

Verify DB_PASSWORD matches in all services.

## Development

### Rebuild Services

```bash
docker-compose build
docker-compose up -d
```

### Access Database

```bash
docker-compose exec ca-db psql -U ca_user -d ca_db
```

### Execute Commands in CA

```bash
docker-compose exec ca bash
```

## License

This is a test CA implementation for X-Road development and testing.
Based on official X-Road CA test scripts from nordic-institute/X-Road.

## Support

For X-Road related questions: https://github.com/nordic-institute/X-Road
