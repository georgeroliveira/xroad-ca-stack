# X-Road CA Docker - Quick Start Guide

## Installation

### 1. Extract Archive

```bash
tar xzf x-road-ca-docker.tar.gz
cd x-road-ca-docker/
```

### 2. Configure Environment

```bash
# Edit .env file
nano .env

# CRITICAL: Change these values
DB_PASSWORD=your_secure_password_here
API_KEY=your_secure_api_key_here
```

### 3. Start Services

```bash
# Using Docker Compose
docker-compose up -d

# Or using Make
make up
```

### 4. Verify Installation

```bash
# Check all services
make health

# Or manually
curl http://localhost:8888/health
curl http://localhost:8888/ocsp
curl http://localhost:8899/health
curl http://localhost:8887/directory
```

### 5. Wait for CA Initialization

```bash
# Monitor CA logs
docker-compose logs -f ca

# Wait for this message:
# === CA Initialization Complete ===
```

## First Certificate

### Generate CSR

```bash
openssl req -new -newkey rsa:2048 -nodes \
  -keyout test.key \
  -out test.csr \
  -subj "/C=FI/O=Test Org/CN=test.example.com"
```

### Sign Certificate

```bash
curl -X POST \
  -H "X-API-Key: your_secure_api_key" \
  -F "csr=@test.csr" \
  -F "profile=auth" \
  http://localhost:8888/api/v1/sign | jq .
```

## Download CA Certificates

```bash
# CA Certificate
curl http://localhost:8888/certs/ca.cert.pem -o ca.cert.pem

# OCSP Certificate  
curl http://localhost:8888/certs/ocsp.cert.pem -o ocsp.cert.pem

# TSA Certificate
curl http://localhost:8888/certs/tsa.cert.pem -o tsa.cert.pem
```

## Run Test Suite

```bash
./test-api.sh
```

## Monitoring (External Stack)

This CA stack exposes Prometheus metrics at `http://localhost:8888/metrics`.

A separate observability stack (`xroad-observability-stack`) handles
visualization and alerting. It connects to this CA via the external
`monitoring` Docker network. See `README.md` for setup.
## Common Commands

```bash
# Start services
make up

# Stop services
make down

# View logs
make logs

# Run tests
make test

# Create backup
make backup

# Check statistics
make stats

# Check health
make health
```

## X-Road Integration

### Central Server Configuration

1. Import CA certificate:
   ```bash
   curl http://your-server:8888/certs/ca.cert.pem
   ```

2. Configure in Central Server:
   - Certificate Profile: `ee.ria.xroad.common.certificateprofile.impl.FiVRKCertificateProfileInfoProvider`
   - OCSP URL: `http://your-server:8888/ocsp`
   - TSA URL: `http://your-server:8899`
   - ACME URL: `http://your-server:8887`

### Security Server Certificate Signing

Generate CSR on Security Server and submit to API:

```bash
# Auth certificate
curl -X POST \
  -H "X-API-Key: your_key" \
  -F "csr=@auth.csr" \
  -F "profile=auth" \
  http://your-server:8888/api/v1/sign

# Sign certificate
curl -X POST \
  -H "X-API-Key: your_key" \
  -F "csr=@sign.csr" \
  -F "profile=sign" \
  http://your-server:8888/api/v1/sign
```

## Troubleshooting

If something doesn't work:

1. Check logs: `docker-compose logs`
2. Verify services: `docker-compose ps`
3. Read `TROUBLESHOOTING.md`

## Next Steps

- Review `README.md` for complete documentation
- Review `ARCHITECTURE.md` for technical details
- Configure backups properly
- Set up monitoring alerts
- Review security settings

## Important Notes

**THIS IS A TEST CA FOR DEVELOPMENT/TESTING ONLY**

For production use:
- Implement HSM for key storage
- Enable proper access controls
- Set up external monitoring
- Implement disaster recovery
- Consider commercial PKI solution (EJBCA Enterprise)

## Support

For issues and questions:
- Check `TROUBLESHOOTING.md`
- Review logs: `docker-compose logs`
- X-Road documentation: https://github.com/nordic-institute/X-Road
