# cleanup-grafana-references.ps1
# Remove referencias obsoletas a Grafana/Prometheus internos
# (que foram movidos para stack separada de observabilidade)
#
# Executar:
#   powershell -ExecutionPolicy Bypass -File .\cleanup-grafana-references.ps1

$ErrorActionPreference = "Stop"
$projectDir = "C:\Users\George\OneDrive\Documents\Dev\projects\xroad-ca-stack"

Set-Location $projectDir

Write-Host ""
Write-Host "=== FIX 1: .env (remover GRAFANA_PASSWORD orfao) ===" -ForegroundColor Cyan

if (Test-Path .env) {
    $envContent = Get-Content .env -Raw
    $envContent = $envContent -replace '\r?\n# Monitoring\r?\nGRAFANA_PASSWORD=.*\r?\n', "`n"
    $envContent = $envContent -replace '\r?\nGRAFANA_PASSWORD=.*\r?\n', "`n"
    Set-Content -Path .env -Value $envContent -NoNewline
    Write-Host "OK: .env limpo" -ForegroundColor Green
} else {
    Write-Host "AVISO: .env nao encontrado (OK)" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "=== FIX 2: .env.example (adicionar DN_*, remover GRAFANA) ===" -ForegroundColor Cyan

$envExampleNew = @"
# ==============================================================================
# xroad-ca-stack - Environment Configuration
# ==============================================================================
# Copy this file to .env and fill in values appropriate for your environment.
# NEVER commit .env to version control.
# ==============================================================================

# ------------------------------------------------------------------------------
# API Authentication
# ------------------------------------------------------------------------------
# Strong API key for the REST API (X-API-Key header).
# Generate with: openssl rand -base64 32
# Minimum length: 16 characters
API_KEY=CHANGE-ME-generate-with-openssl-rand-base64-32

# ------------------------------------------------------------------------------
# Database (PostgreSQL)
# ------------------------------------------------------------------------------
# Strong password for the ca_user PostgreSQL account.
# Generate with: openssl rand -base64 24
DB_PASSWORD=CHANGE-ME-generate-with-openssl-rand-base64-24

# Database connection details (defaults usually work)
DB_HOST=ca-db
DB_PORT=5432
DB_NAME=ca_db
DB_USER=ca_user

# ------------------------------------------------------------------------------
# Application Settings
# ------------------------------------------------------------------------------
# Environment: development | production
# - development: enables /docs Swagger UI, verbose error responses
# - production:  hides /docs, sanitized errors, stricter security
ENVIRONMENT=production

# Log level: DEBUG | INFO | WARNING | ERROR
LOG_LEVEL=INFO

# ------------------------------------------------------------------------------
# CA Identity (DN - Distinguished Name)
# ------------------------------------------------------------------------------
# These values are baked into the generated CA root certificate at first deploy.
# CHANGING THEM AFTER DEPLOY REQUIRES 'docker compose down -v' AND REGENERATING
# THE ENTIRE CA (loses all issued certificates).
#
# Choose names that reflect your organization. Avoid "Test" if this CA will be
# used for any non-trivial environment (HMG, internal production, etc).
DN_CA_O=Internal X-Road CA
DN_CA_CN=X-Road CA Root

DN_OCSP_O=Internal X-Road CA
DN_OCSP_CN=X-Road OCSP Responder

DN_TSA_O=Internal X-Road CA
DN_TSA_CN=X-Road TSA

# ------------------------------------------------------------------------------
# CA Configuration (advanced - defaults are safe)
# ------------------------------------------------------------------------------
# Maximum CSR upload size in bytes (50KB is plenty for X-Road CSRs)
MAX_CSR_SIZE=50000

# CA filesystem layout (inside the ca-shared volume)
CA_DIR=/home/ca/CA
SIGN_SCRIPT=/usr/local/bin/sign.py
REVOKE_SCRIPT=/usr/local/bin/revoke.py

# ------------------------------------------------------------------------------
# Production-only settings (uncomment in production)
# ------------------------------------------------------------------------------
# CORS_ORIGINS=https://your-frontend-domain.example
# TRUSTED_HOSTS=ca.your-domain.example
"@

Set-Content -Path .env.example -Value $envExampleNew -NoNewline
Write-Host "OK: .env.example atualizado (com DN_*, sem GRAFANA)" -ForegroundColor Green

Write-Host ""
Write-Host "=== FIX 3: ARCHITECTURE.md (remover secoes 10 e 11) ===" -ForegroundColor Cyan

$archContent = Get-Content ARCHITECTURE.md -Raw

$replacement = @"
### 10. Monitoring (External Stack)

**Note**: Prometheus, Grafana, Loki, and Alertmanager are NOT part of this stack.
They run in a separate ``xroad-observability-stack`` and connect via the external
``monitoring`` Docker network to scrape the ``ca-api:8888/metrics`` endpoint.

The CA stack only **exposes** metrics - visualization and alerting are
responsibility of the dedicated observability stack.

See ``README.md`` -> "External monitoring stack" for details.

"@

$archContent = $archContent -replace '(?s)### 10\. Prometheus.*?(?=## Data Flow)', $replacement
Set-Content -Path ARCHITECTURE.md -Value $archContent -NoNewline
Write-Host "OK: ARCHITECTURE.md atualizado" -ForegroundColor Green

Write-Host ""
Write-Host "=== FIX 4: QUICKSTART.md (remover refs Grafana/Prometheus) ===" -ForegroundColor Cyan

$quickContent = Get-Content QUICKSTART.md -Raw
$quickContent = $quickContent -replace 'GRAFANA_PASSWORD=your_grafana_password\r?\n', ''

$quickReplacement = @"
## Monitoring (External Stack)

This CA stack exposes Prometheus metrics at ``http://localhost:8888/metrics``.

A separate observability stack (``xroad-observability-stack``) handles
visualization and alerting. It connects to this CA via the external
``monitoring`` Docker network. See ``README.md`` for setup.

"@

$quickContent = $quickContent -replace '(?s)## Access Monitoring.*?(?=## Common Commands)', $quickReplacement
Set-Content -Path QUICKSTART.md -Value $quickContent -NoNewline
Write-Host "OK: QUICKSTART.md atualizado" -ForegroundColor Green

Write-Host ""
Write-Host "=== FIX 5: TROUBLESHOOTING.md (substituir secao 9) ===" -ForegroundColor Cyan

$tshContent = Get-Content TROUBLESHOOTING.md -Raw

$tshReplacement = @"
### 9. Metrics Endpoint Not Responding

**Symptoms**:
- ``curl http://localhost:8888/metrics`` returns error or empty response
- External monitoring stack reports CA target as DOWN

**Diagnosis**:
``````bash
# Test metrics endpoint directly
curl -v http://localhost:8888/metrics

# Check ca-api logs
docker compose logs ca-api --tail=50
``````

**Solution**:
``````bash
# Restart ca-api
docker compose restart ca-api

# Verify monitoring network exists and is connected
docker network inspect monitoring
``````

For external monitoring stack issues (Prometheus, Grafana, Loki),
refer to the ``xroad-observability-stack`` repository.

"@

$tshContent = $tshContent -replace '(?s)### 9\. Prometheus Not Collecting Metrics.*?(?=### 10\. Backup Fails)', $tshReplacement
Set-Content -Path TROUBLESHOOTING.md -Value $tshContent -NoNewline
Write-Host "OK: TROUBLESHOOTING.md atualizado" -ForegroundColor Green

Write-Host ""
Write-Host "=== FIX 6: Makefile (remover check Prometheus) ===" -ForegroundColor Cyan

$makeContent = Get-Content Makefile -Raw
$makeContent = $makeContent -replace '\r?\n\s*@curl -sf http://localhost:9090/-/healthy && echo[^\r\n]*', ''
Set-Content -Path Makefile -Value $makeContent -NoNewline
Write-Host "OK: Makefile atualizado" -ForegroundColor Green

Write-Host ""
Write-Host "=== VALIDACAO FINAL ===" -ForegroundColor Cyan
Write-Host ""
Write-Host "Referencias a 'grafana' restantes (devem ser apenas em README, REFACTOR_REPORT, MANUAL, VALIDATION_REPORT, docker-compose.yml comments, CLAUDE.md):" -ForegroundColor Yellow
Write-Host ""

Get-ChildItem -Recurse -File | `
  Where-Object { $_.FullName -notmatch "node_modules|\.git|dist|\.claude" } | `
  Select-String -Pattern "grafana" -CaseSensitive:$false | `
  Select-Object @{N='File';E={$_.Path -replace [regex]::Escape($projectDir + '\'),''}}, LineNumber, Line | `
  Format-Table -AutoSize -Wrap

Write-Host ""
Write-Host "=== PRONTO ===" -ForegroundColor Green
Write-Host ""
Write-Host "Proximos passos:"
Write-Host "  git diff                     # revisar mudancas"
Write-Host "  git add -A                   # adicionar tudo"
Write-Host "  git commit -m 'docs: cleanup obsolete Grafana/Prometheus references'"
Write-Host "  git push origin main"
Write-Host ""