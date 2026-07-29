# xroad-ca-stack

> Production-grade Docker stack for X-Road Test CA with FastAPI REST management, React admin UI, and PostgreSQL audit logs.

[![X-Road](https://img.shields.io/badge/X--Road-NIIS-blue)](https://x-road.global/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker)](https://docs.docker.com/compose/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115-009688?logo=fastapi)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15-336791?logo=postgresql)](https://www.postgresql.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> ⚠️ **Test CA** — This is a development/test certificate authority. Not for production use as a real PKI without proper hardening (HSM, secure audit logs, formal CA accreditation).

---

## 📋 Overview

`xroad-ca-stack` is a containerized X-Road Test Certificate Authority that evolves the official [NIIS X-Road Ansible test-CA role](https://github.com/nordic-institute/X-Road/tree/develop/ansible/roles/xroad-ca) into a modern Docker-based platform with:

- ✅ **PKI core 100% compatible** with X-Road Ansible templates
- ✅ **REST API** (FastAPI) for programmatic certificate management
- ✅ **Admin Web UI** (React + TypeScript) for visual operations
- ✅ **Persistent audit log** (PostgreSQL) for forensic compliance
- ✅ **OCSP responder** + **TSA timestamping** + **ACME enrollment**
- ✅ **Prometheus metrics** + **structured JSON logs** for observability
- ✅ **Production-grade** middleware: timing-safe auth, request_id propagation, health checks

Designed for X-Road development, staging environments, and PKI experimentation. Validated against X-Road auth and sign certificate profiles.

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────┐
│  Frontend (React + Vite + TypeScript)           │
│  http://localhost:3001                          │
└──────────────────┬──────────────────────────────┘
                   │
┌──────────────────▼──────────────────────────────┐
│  REST API (FastAPI + Gunicorn)                  │
│  http://localhost:8888                          │
│  - /api/v1/sign  /revoke  /certificates         │
│  - /health  /metrics  /docs                     │
└──────────────────┬──────────────────────────────┘
                   │
        ┌──────────┴──────────┬──────────────────┐
        │                     │                  │
   ┌────▼──────┐      ┌───────▼──────┐    ┌──────▼─────┐
   │  CA Core  │      │  PostgreSQL  │    │  OCSP/TSA  │
   │ (OpenSSL) │      │   (audit)    │    │   /ACME    │
   └───────────┘      └──────────────┘    └────────────┘
```

### Services

| Service | Purpose | Tech |
|---------|---------|------|
| `ca` | Core CA signing/revocation | OpenSSL + Python |
| `ca-api` | REST management API | FastAPI + SQLModel |
| `frontend` | Admin web UI | React 18 + Vite + Tailwind |
| `ca-db` | Audit log + cert metadata | PostgreSQL 15 |
| `ocsp` | OCSP responder | Python |
| `tsa` | Timestamping authority | Python |
| `acme` | ACME enrollment endpoint | Python |
| `nginx` | Reverse proxy + static CA cert | Nginx Alpine |
| `crl-updater` | Periodic CRL regeneration | Python |
| `backup` | Automated backup snapshots | Alpine cron |

---

## 🚀 Quick Start

### Prerequisites

- Docker 20.10+ and Docker Compose v2
- 4 GB RAM available for containers
- Linux, macOS, or Windows with Docker Desktop

### 1. Clone

```bash
git clone https://github.com/<your-username>/xroad-ca-stack.git
cd xroad-ca-stack
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env and set strong values for API_KEY and DB_PASSWORD
```

### 3. Create monitoring network

The stack expects an external `monitoring` network (for connecting to a separate observability stack). Create it before first start:

```bash
docker network create monitoring
```

### 4. Start the stack

```bash
docker-compose up -d
```

Wait ~30 seconds for the CA to initialize and generate its root certificate.

### 5. Verify

```bash
# All containers healthy?
docker-compose ps

# API healthy?
curl http://localhost:8888/health
# Expected: {"status":"healthy", "checks":{"database":"ok","ca_filesystem":"ok","openssl":"ok"}}

# Open the UI
open http://localhost:3001    # macOS
xdg-open http://localhost:3001 # Linux
start http://localhost:3001    # Windows
```

Login with the API key you set in `.env`.

---

## 📚 Documentation

- [`MANUAL.md`](MANUAL.md) — Complete operator manual (setup, daily ops, troubleshooting)
- [`ARCHITECTURE.md`](ARCHITECTURE.md) — Architectural decisions and trade-offs
- [`api/README.md`](api/README.md) — Backend API details
- [`frontend/README.md`](frontend/README.md) — Frontend details
- [`tasks/lessons.md`](tasks/lessons.md) — Patterns and gotchas learned during development
- [`BUGFIX_REPORT.md`](BUGFIX_REPORT.md) — History of bugs fixed during development
- [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) — Common issues and resolutions

---

## 🔑 API Usage

### Authentication

All `/api/v1/*` endpoints require the `X-API-Key` header:

```bash
curl -H "X-API-Key: $API_KEY" http://localhost:8888/api/v1/stats
```

### Sign a certificate (auth profile)

```bash
curl -X POST http://localhost:8888/api/v1/sign \
  -H "X-API-Key: $API_KEY" \
  -F "csr=@your-csr.pem" \
  -F "profile=auth"
```

Profiles supported:
- `auth` — Authentication certificate (Key Usage: digital signature, key encipherment, data encipherment, key agreement; EKU: clientAuth + serverAuth; supports SAN)
- `sign` — Signing certificate (Key Usage: nonRepudiation only)

Newly issued certificates are valid for `CERT_VALIDITY_DAYS` days (default
`1095`, i.e. 3 years) and carry a random 127-bit serial. See
[Certificate validity](#certificate-validity) below.

### Revoke

```bash
curl -X POST http://localhost:8888/api/v1/revoke/<serial> \
  -H "X-API-Key: $API_KEY"
```

Optionally with an RFC 5280 reason, as a JSON body or a query parameter:

```bash
curl -X POST http://localhost:8888/api/v1/revoke/<serial> \
  -H "X-API-Key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"reason":"keyCompromise"}'

curl -X POST "http://localhost:8888/api/v1/revoke/<serial>?reason=superseded" \
  -H "X-API-Key: $API_KEY"
```

Accepted reasons: `unspecified` (default), `keyCompromise`, `cACompromise`,
`affiliationChanged`, `superseded`, `cessationOfOperation`, `certificateHold`.
Passing both a body and a query parameter with *different* values is a 400.

The CRL is regenerated immediately on every revoke, hold and unhold — no
waiting for the hourly `crl-updater`.

### Suspend and resume (certificateHold)

`certificateHold` is the one reversible reason. The certificate goes into the
CRL and OCSP answers `revoked`, but it can be brought back:

```bash
# Suspend
curl -X POST http://localhost:8888/api/v1/revoke/<serial> \
  -H "X-API-Key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"reason":"certificateHold"}'          # -> {"status":"hold", ...}

# Resume
curl -X POST http://localhost:8888/api/v1/unhold/<serial> \
  -H "X-API-Key: $API_KEY"                   # -> {"status":"valid", ...}
```

- A held certificate can still be escalated to a permanent reason — revoke it
  again with, say, `keyCompromise`.
- `unhold` on a permanently revoked certificate is a **409**: only a hold can
  be lifted.
- `unhold` on an already-valid certificate is a no-op, not an error.

Both actions are available in the admin UI, on the certificate list and the
certificate detail page.

### Certificate validity

`CERT_VALIDITY_DAYS` in `.env` sets the lifetime of newly issued auth and sign
certificates (default `1095`). It is read by `sign.py` inside the **ca-api**
container, so changing it needs `docker-compose up -d ca-api`. A malformed or
non-positive value makes signing fail loudly rather than silently fall back.

Certificates issued before a change keep the validity they were signed with.

### Full API documentation

Open http://localhost:8888/docs for the auto-generated Swagger UI.

---

## 🔐 Certificate Profiles

This stack issues certificates compatible with the [X-Road specifications](https://x-road.global/architecture-documents):

### Auth Profile (mTLS)

```
Key Usage: critical
  Digital Signature
  Key Encipherment
  Data Encipherment
  Key Agreement
Extended Key Usage:
  TLS Web Client Authentication
  TLS Web Server Authentication
Subject Alternative Name: <preserved from CSR>
```

### Sign Profile (message signing)

```
Key Usage: critical
  Non Repudiation
```

### TSA Certificate

```
Extended Key Usage: critical
  Time Stamping
Key Usage: critical
  Non Repudiation
```

### OCSP Certificate

```
Extended Key Usage: critical
  OCSP Signing
Key Usage: critical
  Digital Signature
```

---

## 🛠️ Tech Stack

### Backend
- **FastAPI 0.115** — REST framework
- **SQLModel 0.0.22** — ORM (SQLAlchemy + Pydantic)
- **Gunicorn + UvicornWorker** — Production WSGI server
- **structlog** — JSON structured logging
- **prometheus-client** — Metrics exposition
- **cryptography** — X.509 / CSR validation
- **PostgreSQL 15** — Database

### Frontend
- **React 18** + **Vite 5** + **TypeScript 5** (strict mode)
- **TanStack Query 5** — Data fetching/cache
- **react-hook-form** + **zod** — Forms + validation
- **Tailwind CSS** + **shadcn/ui** — Styling
- **Recharts** — Charts
- **Nginx Alpine** — Production serving

### Infrastructure
- **Docker** + **Docker Compose**
- **OpenSSL 3.5** — PKI core
- **Alpine Linux** — Base for lightweight services

---

## ✅ Production Readiness Checklist

This stack is **POC/dev/staging ready**. Before deploying to real production:

- [ ] Replace default `API_KEY` and `DB_PASSWORD` with strong random values
- [ ] Set `ENVIRONMENT=production` in `.env` (hides `/docs`)
- [ ] Configure TLS termination (nginx + Let's Encrypt or internal CA)
- [ ] Restrict network exposure (firewall rules, VPN, or SSH tunnel)
- [ ] Setup automated backups to an external destination (S3, NFS)
- [ ] Connect external monitoring stack (Prometheus + Grafana + Loki)
- [ ] Optional: Portainer UI — `ops/portainer/` (separate compose; not in main stack)
- [ ] Test disaster recovery procedure
- [ ] Document operational runbooks
- [ ] Plan API key rotation strategy
- [ ] Consider HSM integration (PKCS#11) for CA private key
- [ ] For ICP-Brasil ACT homologation: pursue formal ITI accreditation

---

## 🤝 Contributing

This project follows the X-Road compatibility contract — any PR that affects PKI configuration must validate against the upstream Ansible templates in [`ansible-reference/`](ansible-reference/).

### Development workflow

1. Fork the repo
2. Create a feature branch
3. Read [`tasks/lessons.md`](tasks/lessons.md) before making changes (it captures non-obvious gotchas)
4. Run tests: `cd api && pytest`
5. Update `tasks/lessons.md` if you discover new patterns
6. Submit PR with description of changes + validation steps

---

## 📜 License

MIT — see [LICENSE](LICENSE).

---

## 🙏 Acknowledgments

- [Nordic Institute for Interoperability Solutions (NIIS)](https://niis.org/) for X-Road and the upstream test-CA Ansible role
- The X-Road open-source community
- FastAPI, React, and the rest of the ecosystem this stack stands on

---

## 🔗 Related Projects

- [X-Road](https://github.com/nordic-institute/X-Road) — Official X-Road core
- [X-Road Documentation](https://docs.x-road.global/) — Official docs
- [EJBCA Community](https://github.com/Keyfactor/ejbca-ce) — Alternative enterprise CA (PKCS#11/HSM)

---

## ⚠️ Disclaimer

This is a **Test CA** intended for development, integration testing, and staging environments. It is **not certified, accredited, or homologated** by any national PKI authority (including ICP-Brasil/ITI). For production use as a public-trust CA, additional steps including HSM integration, secure audit logs, formal accreditation, and Common Criteria compliance are required.

The authors are not affiliated with NIIS. X-Road is a trademark of NIIS.
