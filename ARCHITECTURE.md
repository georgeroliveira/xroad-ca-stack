# X-Road CA - Technical Architecture

## System Overview

This implementation provides a production-grade Certificate Authority infrastructure for X-Road, maintaining the OpenSSL-based architecture while adding enterprise features.

## Component Architecture

### 1. CA Core (OpenSSL)

**Container**: `ca`  
**Base Image**: Ubuntu 22.04  
**Primary Function**: Certificate lifecycle management

**Key Components**:
- OpenSSL 3.x for cryptographic operations
- Custom Python scripts for signing/revocation
- PostgreSQL integration for certificate tracking
- Automated initialization via `init.sh`

**File Structure**:
```
/home/ca/CA/
├── private/        # Private keys (700 permissions)
│   ├── ca.key.pem
│   ├── ocsp.key.pem
│   └── tsa.key.pem
├── certs/          # Public certificates
│   ├── ca.cert.pem
│   ├── ocsp.cert.pem
│   └── tsa.cert.pem
├── newcerts/       # Signed certificates by serial
├── crl/            # Certificate Revocation Lists
├── index.txt       # Certificate database (OpenSSL format)
├── serial          # Next serial number
└── CA.cnf          # OpenSSL configuration
```

**Certificate Profiles**:
- `extensions_auth`: Client authentication (keyUsage: digitalSignature)
- `extensions_sign`: Non-repudiation (keyUsage: nonRepudiation)

### 2. REST API

**Container**: `ca-api`  
**Base Image**: Python 3.11  
**Port**: 8888  
**Framework**: Flask + Gunicorn

**Endpoints**:
- `POST /api/v1/sign` - Sign certificate
- `POST /api/v1/revoke/<serial>` - Revoke certificate
- `GET /api/v1/certificates` - List certificates
- `GET /api/v1/certificate/<serial>` - Get certificate details
- `GET /api/v1/stats` - CA statistics
- `GET /metrics` - Prometheus metrics
- `GET /health` - Health check

**Security**:
- API key authentication via `X-API-Key` header
- CSR validation (key size, DN requirements, signature)
- Rate limiting (future enhancement)

**Logging**:
- Structured JSON logs to `/var/log/ca/audit.jsonl`
- Database audit trail in `audit_log` table
- Prometheus metrics for monitoring

### 3. OCSP Responder

**Container**: `ocsp`  
**Base Image**: Python 3.11  
**Port**: 2560  
**Protocol**: RFC 6960

**Function**:
Responds to OCSP status requests for certificate validation.

**Implementation**:
- Flask wrapper around `openssl ocsp` command
- Reads certificate status from CA's `index.txt`
- Signs responses with OCSP certificate

**Response Types**:
- `good`: Certificate is valid
- `revoked`: Certificate has been revoked
- `unknown`: Certificate not found

### 4. TSA (Time Stamping Authority)

**Container**: `tsa`  
**Base Image**: Python 3.11  
**Port**: 9999  
**Protocol**: RFC 3161

**Function**:
Provides cryptographic timestamps for documents and transactions.

**Implementation**:
- Flask wrapper around `openssl ts` command
- Maintains serial numbers for timestamps
- Signs responses with TSA certificate

**Configuration**:
- Policy OIDs: 1.2.3.4.1, 1.2.3.4.5.6, 1.2.3.4.5.7
- Supported digests: SHA256, SHA384, SHA512
- Accuracy: 1 second + 500 milliseconds

### 5. ACME Server

**Container**: `acme`  
**Base Image**: Python 3.11  
**Port**: 8887  
**Protocol**: RFC 8555 (simplified)

**Function**:
Automated certificate issuance for X-Road Security Servers.

**Endpoints**:
- `GET /directory` - ACME directory
- `GET /acme/new-nonce` - Nonce generation
- `POST /acme/new-account` - Account creation
- `POST /acme/new-order` - Certificate order
- `POST /acme/finalize` - Order finalization

**Note**: Simplified implementation for X-Road use case.

### 6. Nginx Reverse Proxy

**Container**: `nginx`  
**Base Image**: Nginx Alpine  
**Ports**: 8888, 8899, 8887

**Function**:
- Routes requests to backend services
- Serves static content (CRL, certificates)
- Provides unified entry point

**Routing**:
```
:8888/api/*     → ca-api:8888
:8888/ocsp      → ocsp:2560
:8888/crl/*     → Static files
:8888/certs/*   → Static files
:8899/*         → tsa:9999
:8887/*         → acme:8887
```

### 7. PostgreSQL Database

**Container**: `ca-db`  
**Base Image**: PostgreSQL 15 Alpine

**Tables**:

**certificates**:
```sql
- id (serial, PK)
- serial (varchar, unique)
- profile (varchar: auth|sign)
- status (varchar: valid|revoked)
- subject_dn (text)
- issued_at (timestamp)
- revoked_at (timestamp)
- not_before (timestamp)
- not_after (timestamp)
- requester_ip (inet)
```

**audit_log**:
```sql
- id (serial, PK)
- timestamp (timestamp)
- event_type (varchar)
- serial (varchar)
- details (jsonb)
```

**users**:
```sql
- id (serial, PK)
- username (varchar, unique)
- password_hash (varchar)
- role (varchar)
- created_at (timestamp)
- last_login (timestamp)
```

### 8. CRL Updater

**Container**: `crl-updater`  
**Base Image**: Same as CA  
**Function**: Regenerate CRL every hour

**Process**:
1. Sleep 3600 seconds (1 hour)
2. Execute `openssl ca -gencrl`
3. Update `/home/ca/CA/crl/ca.crl.pem`
4. Log update event
5. Repeat

### 9. Backup Service

**Container**: `backup`  
**Base Image**: Alpine  
**Schedule**: Daily at midnight

**Backup Contents**:
- `/data/private` - Private keys
- `/data/certs` - Certificates
- `/data/db` - PostgreSQL data

**Retention**: 30 days

### 10. Monitoring (External Stack)

**Note**: Prometheus, Grafana, Loki, and Alertmanager are NOT part of this stack.
They run in a separate `xroad-observability-stack` and connect via the external
`monitoring` Docker network to scrape the `ca-api:8888/metrics` endpoint.

The CA stack only **exposes** metrics - visualization and alerting are
responsibility of the dedicated observability stack.

See `README.md` -> "External monitoring stack" for details.
## Data Flow

### Certificate Signing Flow

```
Client Request
    │
    ▼
[Nginx :8888/api/v1/sign]
    │
    ▼
[CA API]
    ├─► Validate CSR
    ├─► Check DB for duplicates
    │
    ▼
[CA Core]
    ├─► Execute sign.py
    ├─► OpenSSL ca -sign
    │
    ▼
[Response]
    ├─► Store in DB
    ├─► Update metrics
    ├─► Log to audit trail
    └─► Return certificate to client
```

### OCSP Verification Flow

```
Client Request (OCSP)
    │
    ▼
[Nginx :8888/ocsp]
    │
    ▼
[OCSP Service]
    ├─► Parse request
    ├─► Read index.txt
    ├─► Check certificate status
    │
    ▼
[OpenSSL OCSP]
    ├─► Sign response with OCSP cert
    │
    ▼
[Response]
    └─► Return status (good/revoked/unknown)
```

## Security Model

### Key Management

- **CA Private Key**: 4096-bit RSA, stored in Docker volume
- **OCSP Private Key**: 4096-bit RSA, separate from CA
- **TSA Private Key**: 4096-bit RSA, separate from CA
- **Permissions**: Private keys accessible only by `ca` user (700)

### Access Control

- **API**: API key authentication required
- **Database**: Password-protected, internal network only
- **Volumes**: Mounted read-only where appropriate
- **Secrets**: Stored in `.env` (gitignored)

### Audit Trail

- **JSON Logs**: Timestamped, immutable append-only
- **Database Audit**: JSONB details column for flexible queries
- **Prometheus Metrics**: Long-term retention for analysis

## Scalability Considerations

### Current Limitations

- Single CA instance (no HA)
- Synchronous signing (blocking I/O)
- Local file-based OpenSSL index

### Scaling Options

1. **Horizontal API Scaling**:
   - Deploy multiple `ca-api` instances
   - Use shared CA volume (read-only for API)
   - Implement message queue for signing requests

2. **Database Optimization**:
   - Add connection pooling
   - Implement caching layer (Redis)
   - Partition certificate table by year

3. **High Availability**:
   - Primary/standby CA setup
   - Database replication
   - Load balancer for API instances

## Monitoring & Observability

### Metrics

- Certificate issuance rate
- Signing duration (p50, p95, p99)
- API error rates
- OCSP response times
- Database query performance

### Alerts (Future)

- Certificate expiration warnings
- High error rates
- Disk space for backups
- Database connection failures
- Service health failures

## Compliance Considerations

### Current Implementation

- Audit logging (JSON + database)
- Certificate tracking
- Revocation support
- CRL distribution

### Missing for Production

- HSM integration
- Secure audit log (tamper-proof)
- Certificate policy statements
- Key ceremony procedures
- Disaster recovery plan
- Compliance documentation (CP/CPS)

## Performance Characteristics

### Expected Throughput

- Certificate signing: ~10-50 certs/minute (single instance)
- OCSP responses: ~1000 req/sec
- TSA responses: ~500 req/sec
- API read operations: ~5000 req/sec

### Resource Requirements

**Minimum**:
- 2 CPU cores
- 4 GB RAM
- 20 GB disk

**Recommended**:
- 4 CPU cores
- 8 GB RAM
- 100 GB disk (with logs and backups)

## Integration Points

### X-Road Central Server

1. Import CA certificate
2. Configure OCSP URL
3. Configure TSA URL
4. Set certificate profiles

### X-Road Security Server

1. Generate CSR
2. Submit to CA API
3. Install signed certificate
4. Configure OCSP validation

### External Systems

- SIEM integration via JSON logs
- Monitoring via Prometheus
- Backup integration via volume mounts

## Frontend admin console (UI design system)

Stack preserved: React 18 + Vite 5 + Tailwind CSS 3 + React Router + TanStack Query.

Visual direction is inspired by Cruip Mosaic (structure/density) with Vercel/Geist and Linear
discipline, adapted locally (no Next.js / Tailwind 4 / Cruip branding).

Semantic color model (Feng Shui, functional use only):

- Water (blue): identity, X-Road, focus, links, info
- Wood (green): healthy/valid/success
- Fire (red): revoked/danger/destructive
- Earth (amber): warnings, development environment
- Metal (zinc/gray): shell surfaces, cards, borders, PKI chrome (~75% of UI)

Tokens live in `frontend/tailwind.config.js` and `frontend/src/index.css`
(`text-primary|muted|…`, `surface-*`, `border-*`, `action-*`, `status-*`, nav washes).
Shared primitives: `PageHeader`, `EmptyState`, `FormField`, `IconContainer`, `ui.tsx`.
