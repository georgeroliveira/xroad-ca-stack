# X-Road CA - Troubleshooting Guide

## Quick Diagnostics

### Check All Services

```bash
make health
# or
docker-compose ps
```

Expected output: All services should be "Up" and "healthy".

### Check Logs

```bash
# All services
docker-compose logs --tail=100

# Specific service
docker-compose logs --tail=100 ca
docker-compose logs --tail=100 ca-api
docker-compose logs --tail=100 ocsp
docker-compose logs --tail=100 tsa
```

## Common Issues

### 1. CA Fails to Initialize

**Symptoms**:
- Container exits immediately
- Log shows OpenSSL errors
- No certificates created

**Diagnosis**:
```bash
docker-compose logs ca
```

**Common Causes**:

#### A. Missing Environment Variables

**Error**: `DN_CA_O: parameter not set`

**Solution**:
```bash
# Check .env file
cat .env

# Ensure all DN parameters are set
DN_CA_O=Internal X-Road CA
DN_CA_CN=X-Road CA Root
DN_OCSP_O=Internal X-Road CA
DN_OCSP_CN=X-Road OCSP Responder
DN_TSA_O=Internal X-Road CA
DN_TSA_CN=X-Road TSA
```

#### B. Permission Issues

**Error**: `Permission denied: /home/ca/CA/private`

**Solution**:
```bash
# Reset volumes
docker-compose down -v
docker-compose up -d
```

#### C. OpenSSL Configuration Error

**Error**: `unable to load config`

**Solution**:
```bash
# Rebuild CA container
docker-compose build ca
docker-compose up -d ca
```

### 2. API Returns 401 Unauthorized

**Symptoms**:
- All API requests return 401
- Message: `{"error": "unauthorized"}`

**Diagnosis**:
```bash
# Test with curl
curl -v -H "X-API-Key: your_key" http://localhost:8888/health
```

**Solution**:

Check API key matches:
```bash
# In .env
cat .env | grep API_KEY

# In request
curl -H "X-API-Key: YOUR-API-KEY-HERE" \
  http://localhost:8888/api/v1/stats
```

### 3. Certificate Signing Fails

**Symptoms**:
- API returns 500
- Error message: "Certificate signing failed"

**Diagnosis**:
```bash
docker-compose logs ca-api
```

**Common Causes**:

#### A. Invalid CSR

**Error**: `CSR validation failed: Key size 1024 is too small`

**Solution**:
Generate CSR with at least 2048-bit key:
```bash
openssl req -new -newkey rsa:2048 -nodes \
  -keyout test.key -out test.csr \
  -subj "/C=FI/O=Test/CN=test.example.com"
```

#### B. Missing Required DN Attributes

**Error**: `Missing required DN attribute: C`

**Solution**:
Ensure CSR has C (Country), O (Organization), and CN (Common Name):
```bash
openssl req -new -newkey rsa:2048 -nodes \
  -keyout test.key -out test.csr \
  -subj "/C=FI/O=TestOrg/CN=test.example.com"
```

#### C. CA Not Ready

**Error**: `No such file or directory: /home/ca/CA/private/ca.key.pem`

**Solution**:
Wait for CA initialization:
```bash
docker-compose logs ca | grep "CA Initialization Complete"
```

### 4. OCSP Returns Error

**Symptoms**:
- OCSP verification fails
- Error: "OCSP error"

**Diagnosis**:
```bash
docker-compose logs ocsp

# Test directly
curl -X POST http://localhost:8888/ocsp
```

**Common Causes**:

#### A. Index File Not Accessible

**Solution**:
```bash
# Check volume mount
docker-compose exec ocsp ls -la /home/ca/CA/index.txt

# If missing, restart CA
docker-compose restart ca ocsp
```

#### B. OCSP Certificate Missing

**Solution**:
```bash
# Check OCSP cert exists
docker-compose exec ocsp ls -la /home/ca/CA/certs/ocsp.cert.pem

# If missing, reinitialize CA
docker-compose down -v
docker-compose up -d
```

### 5. TSA Returns Error

**Symptoms**:
- TSA requests fail
- Error: "TSA error"

**Diagnosis**:
```bash
docker-compose logs tsa
```

**Common Causes**:

#### A. Serial File Not Found

**Solution**:
```bash
# Check serial file
docker-compose exec tsa ls -la /app/tsa/tsa.serial

# Create if missing
docker-compose exec tsa sh -c "mkdir -p /app/tsa && echo '01' > /app/tsa/tsa.serial"
docker-compose restart tsa
```

### 6. Database Connection Failures

**Symptoms**:
- API fails to start
- Log shows: "could not connect to server"

**Diagnosis**:
```bash
docker-compose logs ca-db
docker-compose logs ca-api
```

**Common Causes**:

#### A. Wrong Password

**Solution**:
```bash
# Check password in .env
cat .env | grep DB_PASSWORD

# Ensure it matches in docker-compose.yml
# Restart all services
docker-compose down
docker-compose up -d
```

#### B. Database Not Ready

**Solution**:
```bash
# Check database health
docker-compose exec ca-db pg_isready -U ca_user

# Wait for healthy status
docker-compose logs ca-db | grep "database system is ready"
```

### 7. Nginx Returns 502 Bad Gateway

**Symptoms**:
- API unreachable via Nginx
- Error: 502 Bad Gateway

**Diagnosis**:
```bash
docker-compose logs nginx
```

**Common Causes**:

#### A. Backend Service Down

**Solution**:
```bash
# Check service status
docker-compose ps

# Restart specific service
docker-compose restart ca-api
```

#### B. Wrong Port Configuration

**Solution**:
```bash
# Verify ports in nginx.conf
docker-compose exec nginx cat /etc/nginx/nginx.conf

# Check if services are listening
docker-compose exec ca-api netstat -tlnp
```

### 8. CRL Not Updating

**Symptoms**:
- CRL file has old timestamp
- Revoked certificates show as valid

**Diagnosis**:
```bash
docker-compose logs crl-updater

# Check CRL file
docker-compose exec ca openssl crl -in /home/ca/CA/crl/ca.crl.pem -text -noout
```

**Solution**:
```bash
# Restart CRL updater
docker-compose restart crl-updater

# Manual CRL update
docker-compose exec ca openssl ca -config /home/ca/CA/CA.cnf -gencrl \
  -out /home/ca/CA/crl/ca.crl.pem
```

### 9. Metrics Endpoint Not Responding

**Symptoms**:
- `curl http://localhost:8888/metrics` returns error or empty response
- External monitoring stack reports CA target as DOWN

**Diagnosis**:
```bash
# Test metrics endpoint directly
curl -v http://localhost:8888/metrics

# Check ca-api logs
docker compose logs ca-api --tail=50
```

**Solution**:
```bash
# Restart ca-api
docker compose restart ca-api

# Verify monitoring network exists and is connected
docker network inspect monitoring
```

For external monitoring stack issues (Prometheus, Grafana, Loki),
refer to the `xroad-observability-stack` repository.
### 10. Backup Fails

**Symptoms**:
- No backup files in ./backups/
- Backup container exits

**Diagnosis**:
```bash
docker-compose logs backup
```

**Solution**:
```bash
# Check backup directory permissions
ls -la ./backups/

# Create if missing
mkdir -p ./backups
chmod 755 ./backups

# Restart backup service
docker-compose restart backup
```

## Advanced Debugging

### Access Container Shell

```bash
# CA container
docker-compose exec ca bash

# API container
docker-compose exec ca-api bash

# Database
docker-compose exec ca-db psql -U ca_user -d ca_db
```

### Check Volume Contents

```bash
# List volumes
docker volume ls

# Inspect volume
docker volume inspect xroad-ca-docker_ca-private

# Browse volume contents
docker run --rm -v xroad-ca-docker_ca-private:/data alpine ls -la /data
```

### Network Issues

```bash
# Check network
docker network ls
docker network inspect xroad-ca-docker_ca-network

# Test connectivity between containers
docker-compose exec ca-api ping ca
docker-compose exec ca-api ping ca-db
```

### Performance Issues

```bash
# Check resource usage
docker stats

# Check CA API performance
curl -w "@curl-format.txt" -H "X-API-Key: your_key" \
  http://localhost:8888/api/v1/stats

# curl-format.txt:
# time_namelookup:  %{time_namelookup}\n
# time_connect:  %{time_connect}\n
# time_starttransfer:  %{time_starttransfer}\n
# time_total:  %{time_total}\n
```

### Database Issues

```bash
# Connect to database
docker-compose exec ca-db psql -U ca_user -d ca_db

# Check certificate count
SELECT COUNT(*) FROM certificates;

# Check recent certificates
SELECT serial, profile, status, issued_at 
FROM certificates 
ORDER BY issued_at DESC 
LIMIT 10;

# Check audit log
SELECT event_type, COUNT(*) 
FROM audit_log 
GROUP BY event_type;
```

## Disaster Recovery

### Complete Reset

**WARNING**: This deletes all certificates and data!

```bash
# Stop all services
docker-compose down -v

# Remove backups (optional)
rm -rf ./backups/*

# Start fresh
docker-compose up -d
```

### Restore from Backup

```bash
# Stop services
docker-compose down

# List available backups
ls -lh ./backups/

# Extract backup
tar xzf ./backups/ca-backup-YYYYMMDD_HHMMSS.tar.gz -C /tmp/

# Restore volumes (manual process)
# 1. Create volumes
docker volume create xroad-ca-docker_ca-private
docker volume create xroad-ca-docker_ca-certs

# 2. Copy data to volumes
# (requires mounting volumes to temporary container)

# Start services
docker-compose up -d
```

## Getting Help

### Collect Diagnostic Information

```bash
# Create diagnostic bundle
mkdir -p /tmp/ca-diagnostics
docker-compose logs > /tmp/ca-diagnostics/logs.txt
docker-compose ps > /tmp/ca-diagnostics/status.txt
docker-compose config > /tmp/ca-diagnostics/config.txt
docker volume ls > /tmp/ca-diagnostics/volumes.txt
tar czf ca-diagnostics.tar.gz -C /tmp ca-diagnostics/
```

### Report Issues

Include:
- Docker version: `docker --version`
- Docker Compose version: `docker-compose --version`
- OS information: `uname -a`
- Logs from failing service
- Steps to reproduce

## Preventive Maintenance

### Regular Checks

```bash
# Weekly
make health          # Check service health
make stats           # Review certificate statistics
make backup          # Create manual backup

# Monthly
# Review logs for errors
docker-compose logs --since 720h | grep -i error

# Check disk space
df -h ./backups/

# Verify backup integrity
tar tzf ./backups/ca-backup-latest.tar.gz > /dev/null
```

### Monitoring Alerts

Set up alerts for:
- Service health failures
- High error rates in logs
- Disk space < 10%
- Database connection failures
- Certificate expiration (90 days)
