# 📘 MANUAL X-Road CA Stack

> Manual completo para administrar o stack X-Road CA Docker.  
> Versão: 1.0 | Atualizado: 2026-05-07

---

## 📑 ÍNDICE

1. [Visão Geral](#1-visão-geral)
2. [Pré-requisitos](#2-pré-requisitos)
3. [Comandos Básicos do Stack](#3-comandos-básicos-do-stack)
4. [Usando a UI Web](#4-usando-a-ui-web)
5. [Operações via API REST](#5-operações-via-api-rest)
6. [Trabalhando com Certificados](#6-trabalhando-com-certificados)
7. [Logs e Debugging](#7-logs-e-debugging)
8. [Backup e Restauração](#8-backup-e-restauração)
9. [Manutenção Diária](#9-manutenção-diária)
10. [Troubleshooting](#10-troubleshooting)
11. [Deploy em HMG/Produção](#11-deploy-em-hmgprodução)
12. [Comandos de Emergência](#12-comandos-de-emergência)

---

## 1. VISÃO GERAL

### O que é este stack

Stack Docker para Test CA do X-Road, com:
- **CA core** (OpenSSL) - assina certificados auth e sign
- **OCSP** - responde validade de certificados
- **TSA** - timestamping autoridade
- **ACME** - protocolo de enrollment automático
- **REST API** (FastAPI) - gerenciamento via HTTP
- **Frontend** (React) - UI web administrativa
- **PostgreSQL** - banco de dados (audit + certs metadata)
- **Nginx** - reverse proxy

### Arquitetura

```
                     ┌─────────────────┐
                     │  Você (admin)   │
                     └────────┬────────┘
                              │
        ┌─────────────────────┼─────────────────────┐
        │                     │                     │
   :3001 (UI)         :8888 (API)              :8899 (ACME)
        │                     │                     │
   ┌────▼─────┐        ┌──────▼──────┐       ┌──────▼──────┐
   │ Frontend │───────▶│   ca-api    │       │    nginx    │
   │  React   │        │  FastAPI    │       │   reverse   │
   └──────────┘        └──────┬──────┘       └──────┬──────┘
                              │                     │
                       ┌──────▼──────┐       ┌──────▼──────┐
                       │  ca-core    │       │   ocsp/tsa  │
                       │  (OpenSSL)  │       │    /acme    │
                       └──────┬──────┘       └─────────────┘
                              │
                       ┌──────▼──────┐
                       │  PostgreSQL │
                       │   (ca-db)   │
                       └─────────────┘
```

### Portas

| Porta | Serviço | Acesso |
|-------|---------|--------|
| 3001 | Frontend (UI) | http://localhost:3001 |
| 8888 | API REST | http://localhost:8888 |
| 8887 | ACME endpoint | http://localhost:8887 |
| 8899 | Nginx (CA download) | http://localhost:8899 |

### Localização do projeto

```
C:\Users\George\OneDrive\Documents\Dev\projects\X-Road\ansible\x-road-ca-docker\x-road-ca-docker\
```

---

## 2. PRÉ-REQUISITOS

### Software necessário

- ✅ Docker Desktop (rodando)
- ✅ PowerShell (Windows)
- ✅ Browser (Chrome/Edge/Firefox)

### Verificar Docker está rodando

```powershell
docker --version
docker ps
```

Se o segundo comando mostrar containers ou tabela vazia (sem erro), Docker está OK.

### API Key

Sua API Key padrão é:
```
YOUR-API-KEY-HERE
```

Está em `.env` no projeto. **Nunca compartilhe.**

---

## 3. COMANDOS BÁSICOS DO STACK

### 3.1 Navegar até o projeto

```powershell
cd "C:\Users\George\OneDrive\Documents\Dev\projects\X-Road\ansible\x-road-ca-docker\x-road-ca-docker"
```

**Dica:** Crie um atalho. Adicione ao seu PowerShell profile:

```powershell
# Edita o profile
notepad $PROFILE

# Adiciona linha:
function xroad { cd "C:\Users\George\OneDrive\Documents\Dev\projects\X-Road\ansible\x-road-ca-docker\x-road-ca-docker" }
```

Depois é só digitar `xroad` e cai no projeto.

### 3.2 Subir o stack

```powershell
# Subir tudo
docker-compose up -d

# Ver status
docker-compose ps
```

**Esperado:** Todos containers `Up` e healthy.

### 3.3 Parar o stack

```powershell
# Parar (mantém dados)
docker-compose stop

# Parar + remover containers (mantém volumes/dados)
docker-compose down

# Parar + remover TUDO (incluindo dados!)
docker-compose down -v
```

⚠️ **Atenção:** `down -v` apaga **todos os certificados emitidos**. Use só em dev/limpeza completa.

### 3.4 Reiniciar

```powershell
# Reiniciar 1 serviço específico
docker-compose restart ca-api

# Reiniciar tudo
docker-compose restart
```

### 3.5 Ver status detalhado

```powershell
# Status simples
docker-compose ps

# Com health checks
docker-compose ps --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}"

# Recursos consumidos (CPU, RAM)
docker stats --no-stream
```

### 3.6 Atualizar imagens (depois de mudanças no código)

```powershell
# Rebuild só ca-api
docker-compose build --no-cache ca-api
docker-compose up -d ca-api

# Rebuild só frontend
docker-compose build --no-cache frontend
docker-compose up -d frontend

# Rebuild tudo
docker-compose build --no-cache
docker-compose up -d
```

---

## 4. USANDO A UI WEB

### 4.1 Acessar

Abra: **http://localhost:3001**

### 4.2 Login

- **API Key:** `YOUR-API-KEY-HERE`
- Click "Connect"

### 4.3 Navegação

A sidebar tem 5 seções:

#### 📊 Dashboard
- Tela inicial
- 4 cards: Total / Valid / Revoked / Auth-Sign
- 2 gráficos: Profile distribution, Status distribution
- Recent Activity (últimos 10 certificados)
- Indicador "API healthy" no canto superior

#### 📜 Certificates
- Lista todos certificados
- Filtros: status (valid/revoked/hold), profile (auth/sign)
- Busca por subject/serial
- Click numa linha → detalhes
- Ações: View, Revoke (com motivo RFC 5280), Remover suspensão

#### ➕ Sign New
- Assinar novo certificado
- Upload do CSR (.csr ou .pem)
- Selecionar profile (auth ou sign)
- Submit
- Resultado: cert PEM + download button

#### 📋 Audit Log
- Histórico de operações (em desenvolvimento)

#### ⬇️ Downloads
- CA Certificate
- OCSP Certificate
- TSA Certificate
- CRL (lista de revogados)

### 4.4 Logout

Botão "Logout" no canto superior direito.  
**Limpa sessionStorage** - precisa logar de novo.

---

## 5. OPERAÇÕES VIA API REST

### 5.1 Documentação interativa

Abra: **http://localhost:8888/docs**

Swagger UI auto-gerado. Você pode testar endpoints direto na interface.

### 5.2 Endpoints principais

#### Health check (sem auth)
```powershell
Invoke-RestMethod http://localhost:8888/health
```

#### Stats (precisa auth)
```powershell
$apiKey = "YOUR-API-KEY-HERE"
Invoke-RestMethod -Uri "http://localhost:8888/api/v1/stats" -Headers @{"X-API-Key"=$apiKey}
```

#### Listar certificados
```powershell
# Todos
Invoke-RestMethod -Uri "http://localhost:8888/api/v1/certificates" -Headers @{"X-API-Key"=$apiKey}

# Só os válidos
Invoke-RestMethod -Uri "http://localhost:8888/api/v1/certificates?status=valid" -Headers @{"X-API-Key"=$apiKey}

# Só auth
Invoke-RestMethod -Uri "http://localhost:8888/api/v1/certificates?profile=auth" -Headers @{"X-API-Key"=$apiKey}
```

#### Detalhes de um cert específico
```powershell
$serial = "3"
Invoke-RestMethod -Uri "http://localhost:8888/api/v1/certificate/$serial" -Headers @{"X-API-Key"=$apiKey}
```

#### Revogar / suspender / retomar
```powershell
# Revogar com motivo
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:8888/api/v1/revoke/$serial" `
  -Headers @{"X-API-Key"=$apiKey; "Content-Type"="application/json"} `
  -Body '{"reason":"keyCompromise"}'

# Remover suspensão (só funciona em certificado com certificateHold)
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:8888/api/v1/unhold/$serial" `
  -Headers @{"X-API-Key"=$apiKey}
```
Detalhes e regras de transição em [6.6](#66-revogar-certificado) e
[6.7](#67-suspender-e-retomar-um-certificado-certificatehold).

#### Métricas Prometheus
```powershell
# Tudo
Invoke-WebRequest http://localhost:8888/metrics -UseBasicParsing | Select-Object -ExpandProperty Content

# Só métricas ca_*
$metrics = Invoke-WebRequest http://localhost:8888/metrics -UseBasicParsing
$metrics.Content -split "`n" | Select-String "^ca_"
```

---

## 6. TRABALHANDO COM CERTIFICADOS

### 6.1 Gerar um CSR para teste

#### Dentro do container (mais fácil)

```powershell
docker-compose exec ca bash -c "cd /tmp && cat > san.cnf << 'EOF'
[req]
distinguished_name = req_distinguished_name
req_extensions = v3_req
prompt = no

[req_distinguished_name]
C = BR
O = Test Org
CN = test.xroad.local

[v3_req]
subjectAltName = @alt_names

[alt_names]
DNS.1 = test.xroad.local
DNS.2 = test-alt.xroad.local
EOF
openssl req -new -newkey rsa:2048 -nodes -keyout test.key -out test.csr -config san.cnf 2>/dev/null
echo OK"
```

CSR fica em `/tmp/test.csr` dentro do container `ca`.

#### Fora do container (Windows com OpenSSL instalado)

```powershell
# Cria CSR e key local
openssl req -new -newkey rsa:2048 -nodes `
  -keyout test.key -out test.csr `
  -subj "/C=BR/O=Test Org/CN=test.xroad.local"
```

### 6.2 Assinar via UI

1. Frontend → "Sign New"
2. Upload `test.csr`
3. Profile: `auth` ou `sign`
4. "Sign Certificate"
5. Copia/baixa o PEM resultante

### 6.3 Assinar via API REST (PowerShell)

```powershell
$apiKey = "YOUR-API-KEY-HERE"

# Caminho do CSR local
$csrPath = "C:\caminho\test.csr"

# Sign auth profile (curl é mais simples para multipart)
curl.exe -X POST `
  -H "X-API-Key: $apiKey" `
  -F "csr=@$csrPath" `
  -F "profile=auth" `
  http://localhost:8888/api/v1/sign
```

### 6.4 Assinar via API dentro do container

```powershell
docker-compose exec ca bash -c "curl -s -X POST `
  -H 'X-API-Key: YOUR-API-KEY-HERE' `
  -F 'csr=@/tmp/test.csr' `
  -F 'profile=auth' `
  http://ca-api:8888/api/v1/sign"
```

### 6.5 Validar um certificado emitido

```powershell
# Salvar PEM em arquivo
$cert = Get-Content auth-response.json | ConvertFrom-Json
$cert.certificate | Out-File -Encoding ascii cert.pem

# Examinar
docker-compose exec ca openssl x509 -in /tmp/cert.pem -text -noout
```

### 6.6 Revogar certificado

#### Via UI
1. Certificates → clique na linha (ou no ícone de lixeira)
2. Escolha o **Motivo (RFC 5280)** — o padrão é "Não especificado"
3. Confirmar

#### Via API
```powershell
$serial = "3F1A9C..."

# Sem motivo (equivale a "unspecified")
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:8888/api/v1/revoke/$serial" `
  -Headers @{"X-API-Key"=$apiKey}

# Com motivo
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:8888/api/v1/revoke/$serial" `
  -Headers @{"X-API-Key"=$apiKey; "Content-Type"="application/json"} `
  -Body '{"reason":"keyCompromise"}'
```

Motivos aceitos: `unspecified` (padrão), `keyCompromise`, `cACompromise`,
`affiliationChanged`, `superseded`, `cessationOfOperation`, `certificateHold`.

O motivo vai para a CRL, para o OCSP e para o `audit_log`. A CRL é
regenerada na hora — não é preciso esperar o `crl-updater` horário.

> `unspecified` é gravado **sem** a extensão reasonCode, como recomenda a
> RFC 5280 §5.3.1. É por isso que revogar sem motivo continua produzindo
> exatamente a mesma entrada de antes desta versão.

### 6.7 Suspender e retomar um certificado (certificateHold)

`certificateHold` é o único motivo reversível: o certificado entra na CRL e
o OCSP responde `revoked`, mas dá para voltar atrás. Útil quando ainda se
está investigando se houve comprometimento.

#### Via UI
- **Suspender:** mesmo fluxo de revogação, escolhendo "Suspensão temporária
  (reversível)". O diálogo muda de "Revogar" para "Suspender".
- **Retomar:** botão "Remover suspensão", na lista ou no detalhe. O status
  aparece como **Suspenso** (badge âmbar).

#### Via API
```powershell
# Suspender
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:8888/api/v1/revoke/$serial" `
  -Headers @{"X-API-Key"=$apiKey; "Content-Type"="application/json"} `
  -Body '{"reason":"certificateHold"}'      # -> status = "hold"

# Retomar
Invoke-RestMethod -Method Post `
  -Uri "http://localhost:8888/api/v1/unhold/$serial" `
  -Headers @{"X-API-Key"=$apiKey}           # -> status = "valid"
```

Regras:
- Suspenso → revogado permanentemente: é só revogar de novo com outro
  motivo. A CA remove a suspensão e aplica o motivo definitivo numa
  operação só.
- `unhold` num certificado revogado permanentemente responde **409**.
  Só suspensão pode ser removida.
- `unhold` num certificado já válido não faz nada e responde 200.

#### Conferir no OCSP
```powershell
# Suspenso responde "revoked"; depois do unhold volta a "good"
openssl ocsp -issuer ca.cert.pem -cert cert.pem `
  -url http://localhost:8888/ocsp -resp_text
```

### 6.8 Validade dos certificados emitidos

Certificados novos valem `CERT_VALIDITY_DAYS` dias (padrão `1095`, 3 anos),
definido no `.env`. Quem lê a variável é o `sign.py` **dentro do container
ca-api**, então mudar exige:

```powershell
docker compose up -d ca-api
```

Um valor inválido (não inteiro ou menor que 1) faz a assinatura falhar com
erro explícito, em vez de cair para o padrão silenciosamente.

Certificados já emitidos mantêm a validade com que foram assinados —
inclusive os de 20 anos emitidos antes desta versão.

### 6.9 Baixar CA Certificate (para configurar Security Server)

#### Via UI
1. Downloads → "Download CA Certificate"

#### Via PowerShell
```powershell
Invoke-WebRequest -Uri "http://localhost:8899/certs/ca.cert.pem" `
  -OutFile "ca.cert.pem"
```

---

## 7. LOGS E DEBUGGING

### 7.1 Ver logs em tempo real

```powershell
# Todos os serviços
docker-compose logs -f

# Só 1 serviço
docker-compose logs -f ca-api
docker-compose logs -f ca

# Últimas 50 linhas
docker-compose logs --tail=50 ca-api

# Últimas 1h
docker-compose logs --since=1h ca-api
```

### 7.2 Logs JSON estruturados (ca-api)

Os logs do ca-api são JSON. Cada linha tem:
- `timestamp` - quando aconteceu
- `level` - info/warning/error
- `event` - tipo do evento
- `request_id` - UUID único da request
- `path`, `method`, `status` - dados HTTP

### 7.3 Debug por request_id

Quando algo dá erro, você pega o `request_id` da resposta de erro e busca:

```powershell
docker-compose logs ca-api | Select-String "60000e9d-2b42-4490-b174-01920035d34a"
```

Isso mostra TUDO daquela request específica.

### 7.4 Ver métricas Prometheus

```powershell
$metrics = (Invoke-WebRequest http://localhost:8888/metrics -UseBasicParsing).Content
$metrics -split "`n" | Select-String "^ca_"
```

### 7.5 Verificar saúde dos serviços

```powershell
# Health do API (3 checks)
Invoke-RestMethod http://localhost:8888/health

# Resposta esperada:
# status: healthy
# checks: { database: ok, ca_filesystem: ok, openssl: ok }
```

### 7.6 Ver DB diretamente

```powershell
# Conectar no PostgreSQL
docker-compose exec ca-db psql -U ca_user -d ca_db

# Dentro do psql:
\dt                                           # listar tabelas
SELECT * FROM certificates;                   # ver certs
SELECT * FROM audit_log ORDER BY id DESC LIMIT 10;  # últimos eventos
\q                                            # sair
```

---

## 8. BACKUP E RESTAURAÇÃO

### 8.1 Backup automático

O serviço `xroad-ca-backup` faz backup automaticamente.

```powershell
# Ver os backups
docker-compose exec backup ls -la /backups
```

### 8.2 Backup manual

```powershell
# Dump do PostgreSQL
docker-compose exec ca-db pg_dump -U ca_user ca_db > backup-db-$(Get-Date -Format "yyyyMMdd-HHmm").sql

# Backup volumes (PowerShell precisa de admin para tar)
$timestamp = Get-Date -Format "yyyyMMdd-HHmm"
docker run --rm `
  -v x-road-ca-docker_ca-shared:/source:ro `
  -v "${PWD}/backups:/backup" `
  alpine tar czf "/backup/ca-shared-$timestamp.tar.gz" -C /source .
```

### 8.3 Restaurar DB

```powershell
# Parar API (não pode escrever durante restore)
docker-compose stop ca-api

# Restaurar
Get-Content backup-db-20260507.sql | docker-compose exec -T ca-db psql -U ca_user -d ca_db

# Subir API novamente
docker-compose start ca-api
```

---

## 9. MANUTENÇÃO DIÁRIA

### 9.1 Checklist diário (5 min)

```powershell
cd "C:\Users\George\OneDrive\Documents\Dev\projects\X-Road\ansible\x-road-ca-docker\x-road-ca-docker"

# 1. Status containers
docker-compose ps

# 2. Saúde da API
Invoke-RestMethod http://localhost:8888/health

# 3. Stats
$apiKey = "YOUR-API-KEY-HERE"
Invoke-RestMethod -Uri "http://localhost:8888/api/v1/stats" -Headers @{"X-API-Key"=$apiKey}

# 4. Logs últimos 5 min (procurar errors)
docker-compose logs --since=5m | Select-String -Pattern "error|warning" -CaseSensitive:$false
```

### 9.2 Checklist semanal (15 min)

```powershell
# 1. Verificar disco
docker system df

# 2. Limpar imagens antigas (cuidado!)
docker image prune -f

# 3. Verificar se certs do CA não vão expirar
docker-compose exec ca openssl x509 -in /home/ca/CA/certs/ca.cert.pem -noout -enddate
docker-compose exec ca openssl x509 -in /home/ca/CA/certs/ocsp.cert.pem -noout -enddate
docker-compose exec ca openssl x509 -in /home/ca/CA/certs/tsa.cert.pem -noout -enddate

# 4. Ver tamanho dos volumes
docker volume ls
docker system df -v
```

### 9.3 Checklist mensal

- ✅ Rotacionar API key (mudar `.env` + rebuild ca-api)
- ✅ Backup completo manual
- ✅ Verificar audit log no DB
- ✅ Limpar logs antigos: `docker-compose logs --tail=0`
- ✅ Atualizar dependências (cuidado em produção)

---

## 10. TROUBLESHOOTING

### 10.1 Container não sobe

**Sintoma:** `docker-compose ps` mostra `Restarting` ou `Exited`

```powershell
# 1. Ver logs do container
docker-compose logs <serviço>

# 2. Verificar se outro container precisa subir antes
docker-compose ps

# 3. Tentar subir o serviço sozinho
docker-compose up <serviço>
# (sem -d, mostra logs em tempo real)
```

### 10.2 API retorna 401 mesmo com API key correta

**Causa comum:** API key tem caracteres especiais que precisam escape.

```powershell
# ERRADO: aspas simples na shell
$apiKey = 'YOUR-API-KEY-HERE'

# CERTO: aspas duplas + variável
$apiKey = "YOUR-API-KEY-HERE"

# Verificar valor
Write-Host "Key: '$apiKey'"
```

### 10.3 Frontend mostra "Cannot reach server"

```powershell
# 1. Verificar API rodando
docker-compose ps ca-api

# 2. Testar API diretamente
Invoke-RestMethod http://localhost:8888/health

# 3. Verificar CORS no nginx do frontend
docker-compose logs frontend
```

### 10.4 "Permission denied" ao gerar CRL

**Sintoma:** Logs do `ca` mostram permission denied no primeiro start.

**Causa:** Race condition no entrypoint.

**Solução:** Restart do container.

```powershell
docker-compose restart ca
```

### 10.5 Sign falha com erro OpenSSL

```powershell
# 1. Ver erro completo
docker-compose logs ca-api --tail=50

# 2. Buscar request_id da resposta de erro
# 3. Filtrar logs por esse request_id
docker-compose logs ca-api | Select-String "<request_id>"

# 4. Tentar sign manual no container ca
docker-compose exec ca bash
# Dentro:
cd /home/ca/CA
openssl ca -config CA.cnf -in /tmp/test.csr -out /tmp/test.crt -batch
```

### 10.6 Disk full

```powershell
# Ver onde está cheio
docker system df

# Limpar imagens não usadas
docker system prune -a -f

# Limpar volumes orphans (CUIDADO - pode apagar dados)
docker volume prune -f
```

### 10.7 Stack lento

```powershell
# Ver consumo
docker stats --no-stream

# Se ca-api estiver consumindo muita RAM, restart
docker-compose restart ca-api

# Se DB estiver lento, vacuum
docker-compose exec ca-db psql -U ca_user -d ca_db -c "VACUUM ANALYZE;"
```

---

## 11. DEPLOY EM HMG/PRODUÇÃO

### 11.1 Pré-requisitos no servidor Ubuntu

```bash
# Instalar Docker
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER

# Logout/login para aplicar grupo
```

### 11.2 Copiar projeto

No Windows:
```powershell
# Compactar projeto (sem node_modules, .git, etc)
$timestamp = Get-Date -Format "yyyyMMdd"
tar -czf "xroad-ca-$timestamp.tar.gz" `
  --exclude='node_modules' `
  --exclude='.git' `
  --exclude='backups' `
  --exclude='*.json' `
  -C "C:\Users\George\OneDrive\Documents\Dev\projects\X-Road\ansible\x-road-ca-docker" `
  x-road-ca-docker

# Copiar para servidor
scp xroad-ca-$timestamp.tar.gz user@servidor:~/
```

No servidor Ubuntu:
```bash
# Extrair
tar -xzf xroad-ca-*.tar.gz
cd x-road-ca-docker

# Editar .env com valores de PRODUÇÃO
nano .env
# Mudar: API_KEY, DB_PASSWORD, ENVIRONMENT=production

# Subir
docker-compose up -d
```

### 11.3 Configurar firewall

```bash
# UFW
sudo ufw allow 8888/tcp  # API
sudo ufw allow 8887/tcp  # ACME
sudo ufw allow 3001/tcp  # Frontend (ou bloqueie e use SSH tunnel)
sudo ufw enable
```

### 11.4 SSH tunnel para acessar UI

Se não quiser expor a UI:

```powershell
# No Windows
ssh -L 3001:localhost:3001 user@servidor

# Acessa http://localhost:3001 no Windows, mas serve do servidor
```

### 11.5 Configurar TLS (próxima iteração)

⚠️ **Importante:** Em produção real, configure HTTPS:
- Let's Encrypt + nginx
- Ou certificado da própria CA criada

---

## 12. COMANDOS DE EMERGÊNCIA

### 🚨 Stack travou completamente

```powershell
# Mata tudo, força
docker-compose kill

# Remove containers
docker-compose down

# Sobe novamente
docker-compose up -d
```

### 🚨 Acabei de fazer algo errado e quero voltar

```powershell
# Se ainda não fez commit, você tem os arquivos no Git
cd "C:\Users\George\OneDrive\Documents\Dev\projects\X-Road\ansible\x-road-ca-docker\x-road-ca-docker"
git status
git diff
git checkout .  # reverte tudo
```

### 🚨 Container tem dados que preciso recuperar

```powershell
# Copiar arquivo de DENTRO do container para fora
docker cp xroad-ca-core:/home/ca/CA/certs/ca.cert.pem .\ca.cert.pem

# Listar arquivos no container
docker-compose exec ca ls -la /home/ca/CA/
```

### 🚨 Esqueci a API key

```powershell
# Ver no .env
Get-Content .env | Select-String "API_KEY"
```

### 🚨 Stack não responde mais

```powershell
# Ver o que está consumindo
docker stats --no-stream

# Restart Docker Desktop (Windows)
# Botão direito no ícone Docker → Restart
```

### 🚨 Preciso resetar tudo do zero

⚠️ **CUIDADO:** Apaga TODOS os certificados emitidos.

```powershell
# Backup primeiro!
docker-compose exec ca-db pg_dump -U ca_user ca_db > backup-emergencial-$(Get-Date -Format "yyyyMMddHHmm").sql

# Reset completo
docker-compose down -v
docker network create monitoring
docker-compose up -d
```

---

## 📞 ATALHOS ÚTEIS

### Comandos mais usados (cole no PowerShell profile)

```powershell
# Adicionar em $PROFILE
function xroad { cd "C:\Users\George\OneDrive\Documents\Dev\projects\X-Road\ansible\x-road-ca-docker\x-road-ca-docker" }
function xroad-up { docker-compose up -d; docker-compose ps }
function xroad-down { docker-compose down }
function xroad-logs { docker-compose logs -f $args }
function xroad-status { docker-compose ps; Invoke-RestMethod http://localhost:8888/health }
function xroad-ui { Start-Process "http://localhost:3001" }
function xroad-api { Start-Process "http://localhost:8888/docs" }
function xroad-stats {
    $apiKey = "YOUR-API-KEY-HERE"
    Invoke-RestMethod -Uri "http://localhost:8888/api/v1/stats" -Headers @{"X-API-Key"=$apiKey}
}
```

Depois recarrega o profile:
```powershell
. $PROFILE
```

Agora basta digitar `xroad`, `xroad-up`, `xroad-status`, etc.

---

## 📚 ARQUIVOS DE REFERÊNCIA NO PROJETO

| Arquivo | Para que serve |
|---------|----------------|
| `README.md` | Visão geral do projeto |
| `ARCHITECTURE.md` | Decisões arquiteturais |
| `BUGFIX_REPORT.md` | Histórico de bugs corrigidos |
| `REFACTOR_REPORT.md` | Antes/depois da refatoração FastAPI |
| `FRONTEND_REPORT.md` | Detalhes do frontend |
| `tasks/lessons.md` | Patterns aprendidos (atualizar sempre!) |
| `CLAUDE.md` | Configuração do Claude Code |
| `TROUBLESHOOTING.md` | Guia de troubleshooting |
| `QUICKSTART.md` | Início rápido |
| `api/README.md` | Detalhes do backend FastAPI |
| `frontend/README.md` | Detalhes do frontend React |

---

## 🎯 FLUXOS COMUNS DO DIA A DIA

### Fluxo 1: Cliente pede um certificado novo

1. Cliente envia o CSR para você (email, etc)
2. Salva localmente: `cliente-fulano.csr`
3. Frontend → Sign New → upload + profile
4. Click Sign
5. Baixa o PEM resultante
6. Envia para o cliente

### Fluxo 2: Cliente reporta cert comprometido (revogar)

1. Cliente informa qual cert (serial number)
2. Frontend → Certificates → buscar serial
3. Click na linha → Revoke
4. Confirmar
5. CRL atualiza em até 1 hora (ou force restart do crl-updater)

### Fluxo 3: Configurar Security Server X-Road

1. Frontend → Downloads → CA Certificate
2. Importar no Central Server X-Road
3. Configurar OCSP URL: `http://seu-servidor:2560`
4. Configurar TSA URL: `http://seu-servidor:9999`
5. Security Server faz CSR
6. Você assina (Fluxo 1)
7. Cliente importa o cert

### Fluxo 4: Investigar incidente

1. Cliente reporta problema (ex: "cert serial 47 não funciona")
2. Frontend → Certificates → buscar 47
3. Verificar status (valid? revoked? expired?)
4. Se válido, ver logs:
   ```powershell
   docker-compose logs ca-api | Select-String "serial.*47"
   ```
5. Identificar request_id daquele cert
6. Filtrar logs por request_id
7. Reportar findings

---

## ✅ CHECKLIST PRODUÇÃO READY

Antes de deploy real em produção:

- [ ] Mudar API_KEY (não usar default)
- [ ] Mudar DB_PASSWORD (não usar default)
- [ ] Configurar ENVIRONMENT=production no .env
- [ ] Configurar TLS/HTTPS
- [ ] Configurar firewall
- [ ] Setup backup automático para destino externo (S3, NAS)
- [ ] Conectar stack monitoring (Prometheus/Grafana)
- [ ] Documentar plano de disaster recovery
- [ ] Treinar 2ª pessoa para administrar (bus factor)
- [ ] Testar restore de backup
- [ ] Configurar alertas (cert expiry, disk full, etc)

---

**🎉 Você agora está apto a administrar todo o stack!**

Em caso de dúvida, abra este manual ou consulte:
- `tasks/lessons.md` para patterns conhecidos
- `BUGFIX_REPORT.md` para soluções de bugs já encontrados
- `TROUBLESHOOTING.md` para problemas comuns

🚀
