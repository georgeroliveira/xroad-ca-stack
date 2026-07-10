#!/bin/bash
# deploy-xroad-ca-stack.sh | georgeroliveira | MIT
# Ubuntu 24.04+ LTS (x86_64) | X-Road Test CA Docker Stack | deploy

set -euo pipefail
set -o errtrace
umask 027

# ===== Constantes =====

declare -r STACK_VERSION="1.0.0"
declare -ra UBUNTU_SUPPORTED_VERSIONS=(24.04 26.04)

<<<<<<< HEAD
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
declare -r PROJECT_DIR="${SCRIPT_DIR}"
=======
# Diretório absoluto onde este script está localizado.
# Isso evita dependência de um caminho fixo como /opt/xroad-ca-stack.
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" >/dev/null 2>&1 && pwd -P)"
[[ -n "$SCRIPT_DIR" ]] || { echo "[ERRO] Não foi possível resolver o diretório do script" >&2; exit 1; }

declare -r SCRIPT_DIR
declare -r PROJECT_DIR="${XROAD_CA_PROJECT_DIR:-$SCRIPT_DIR}"
>>>>>>> 83fa505 (ajuste no script de deploy da ca)
declare -r ENV_FILE="${PROJECT_DIR}/.env"
declare -r ENV_EXAMPLE="${PROJECT_DIR}/.env.example"
declare -r COMPOSE_FILE="${PROJECT_DIR}/docker-compose.yml"
declare -r CREDS_FILE="${PROJECT_DIR}/.credentials.txt"

declare -r MONITORING_NETWORK="monitoring"
declare -r API_HOST="localhost"
declare -r API_PORT="8888"
declare -r FRONTEND_PORT="3001"
declare -r ACME_PORT="8887"
declare -r NGINX_PORT="8899"

declare -r MIN_RAM_MB=1024
declare -r MIN_DISK_MB=10240
declare -r MIN_API_KEY_LENGTH=16

declare -r HEALTH_CHECK_TIMEOUT=120
declare -r HEALTH_CHECK_INTERVAL=5

declare -r LOG_FILE="/var/log/xroad-ca-stack-deploy.log"

# Feature flags com override de ambiente
SKIP_BUILD="${SKIP_BUILD:-false}"
readonly SKIP_BUILD

NO_CACHE="${NO_CACHE:-true}"
readonly NO_CACHE

PRESERVE_DATA="${PRESERVE_DATA:-false}"
readonly PRESERVE_DATA

ENVIRONMENT_MODE="${ENVIRONMENT_MODE:-production}"
readonly ENVIRONMENT_MODE

# ===== Log Setup =====

exec > >(tee -a "$LOG_FILE") 2>&1

# ===== Funções de Infraestrutura =====

log() {
  local tipo="$1"; shift
  local msg="$*"
  local cor=""

  case "$tipo" in
    INFO) cor="\033[1;34m" ;;
    OK)   cor="\033[1;32m" ;;
    WARN) cor="\033[1;33m" ;;
    ERRO) cor="\033[1;31m" ;;
    *)    cor="" ;;
  esac

  echo -e "${cor}[$tipo]\033[0m $msg"
}

die() {
  log ERRO "$*"
  exit 1
}

on_err() {
  log ERRO "Falha na linha ${1}: ${2}"
  log ERRO "Log: ${LOG_FILE}"
  exit 1
}

trap 'on_err "$LINENO" "$BASH_COMMAND"' ERR

# ===== Checagens Pré-Deploy =====

require_root() {
  [[ "$(id -u)" -eq 0 ]] || die "Execute como root: sudo $0"
}

validar_ubuntu() {
  source /etc/os-release 2>/dev/null || die "Não foi possível identificar o sistema operacional"

  [[ "${ID:-}" == "ubuntu" ]] || die "Sistema não suportado: ${ID:-desconhecido}"

  local v supported=false
  for v in "${UBUNTU_SUPPORTED_VERSIONS[@]}"; do
    if [[ "${VERSION_ID:-}" == "$v" ]]; then
      supported=true
      break
    fi
  done

  [[ "$supported" == "true" ]] \
    || die "Ubuntu ${VERSION_ID:-desconhecido} não suportado. Suportados: ${UBUNTU_SUPPORTED_VERSIONS[*]}"

  log OK "Ubuntu ${VERSION_ID} (${VERSION_CODENAME}) OK"
}

check_disk_ram() {
  local ram_mb var_free_kb var_free_mb

  ram_mb="$(free -m | awk '/^Mem:/ {print $2}')"
  var_free_kb="$(df -Pk /var | awk 'NR==2 {print $4}')"

  [[ "$ram_mb" =~ ^[0-9]+$ ]] || die "Erro ao validar RAM"
  [[ "$var_free_kb" =~ ^[0-9]+$ ]] || die "Erro ao validar disco em /var"

  var_free_mb=$((var_free_kb / 1024))

  [[ "$ram_mb" -ge "$MIN_RAM_MB" ]] \
    || die "RAM insuficiente: ${ram_mb}MB (mínimo: ${MIN_RAM_MB}MB)"
  [[ "$var_free_mb" -ge "$MIN_DISK_MB" ]] \
    || die "Disco insuficiente em /var: ${var_free_mb}MB (mínimo: ${MIN_DISK_MB}MB)"

  log OK "RAM: ${ram_mb}MB | /var livre: ${var_free_mb}MB"
}

check_docker() {
  log INFO "Validando Docker..."

  command -v docker >/dev/null 2>&1 \
    || die "Docker não instalado. Instale: https://docs.docker.com/engine/install/ubuntu/"

  docker version >/dev/null 2>&1 \
    || die "Docker daemon não está rodando ou usuário sem permissão"

  docker compose version >/dev/null 2>&1 \
    || die "Docker Compose plugin não instalado: apt install docker-compose-plugin"

  local docker_version compose_version
  docker_version="$(docker version --format '{{.Server.Version}}' 2>/dev/null)"
  compose_version="$(docker compose version --short 2>/dev/null)"

  log OK "Docker ${docker_version} | Compose ${compose_version}"
}

check_dependencies() {
  log INFO "Validando dependências..."

  local cmd faltando=()
  for cmd in curl jq ss openssl tee awk; do
    command -v "$cmd" >/dev/null 2>&1 || faltando+=("$cmd")
  done

  if [[ "${#faltando[@]}" -gt 0 ]]; then
    die "Dependências faltando: ${faltando[*]}. Instale: apt install -y ${faltando[*]}"
  fi

  log OK "Dependências OK"
}

check_project_dir() {
  log INFO "Validando estrutura do projeto..."

  log INFO "SCRIPT_DIR=${SCRIPT_DIR}"
  log INFO "PROJECT_DIR=${PROJECT_DIR}"

  [[ -d "$PROJECT_DIR" ]] || die "Diretório não encontrado: $PROJECT_DIR"
  [[ -f "$COMPOSE_FILE" ]] || die "docker-compose.yml não encontrado em $PROJECT_DIR"
  [[ -f "$ENV_EXAMPLE" ]] || die ".env.example não encontrado em $PROJECT_DIR"

  cd "$PROJECT_DIR" || die "Não foi possível entrar em $PROJECT_DIR"

  log OK "Estrutura do projeto OK (${PROJECT_DIR})"
}

check_portas_disponiveis() {
  log INFO "Verificando portas necessárias..."

  local porta processo
  for porta in "$API_PORT" "$FRONTEND_PORT" "$ACME_PORT" "$NGINX_PORT"; do
    if ss -lntp 2>/dev/null | grep -q ":${porta} "; then
      processo="$(ss -lntp 2>/dev/null | awk -v p=":${porta} " '$0 ~ p {print $NF}' | head -1)"

      if echo "$processo" | grep -q "docker-proxy"; then
        log WARN "Porta ${porta} ocupada por Docker (stack anterior). Será liberada no down."
      else
        die "Porta ${porta} ocupada por outro processo: ${processo}"
      fi
    fi
  done

  log OK "Portas ${API_PORT}, ${FRONTEND_PORT}, ${ACME_PORT}, ${NGINX_PORT} OK"
}

# ===== Geração de Credenciais =====

gerar_credencial() {
  local tamanho="$1"
  openssl rand -base64 64 | tr -d '=+/\n' | head -c "$tamanho"
}

salvar_credenciais_arquivo() {
  local api_key="$1"
  local db_password="$2"
  local server_ip

  server_ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  [[ -z "$server_ip" ]] && server_ip="localhost"

  cat > "$CREDS_FILE" <<EOF
==============================================================================
xroad-ca-stack — Credenciais
==============================================================================
Gerado em:    $(date '+%Y-%m-%d %H:%M:%S')
Servidor:     $(hostname -f 2>/dev/null || hostname)
IP:           ${server_ip}

API_KEY:      ${api_key}
DB_PASSWORD:  ${db_password}

Proximo passo (1a execucao):
  1. Abra o frontend: http://${server_ip}:${FRONTEND_PORT}
  2. Preencha o wizard "Configurar nova CA" (nome do cliente)
  3. Faca login com a API_KEY acima

Endpoints:
  Frontend:   http://${server_ip}:${FRONTEND_PORT}
  API:        http://${server_ip}:${API_PORT}
  Swagger:    http://${server_ip}:${API_PORT}/docs

==============================================================================
ATENCAO: Salve estas credenciais em local seguro (KeePass/1Password).
         Apos salvar, remova este arquivo: rm ${CREDS_FILE}
==============================================================================
EOF

  chmod 0400 "$CREDS_FILE"
  chown root:root "$CREDS_FILE"
}

# ===== Configuração de Ambiente =====

configurar_env_file() {
  log INFO "Configurando .env (API_KEY + DB_PASSWORD; DN_* opcional via wizard)..."

  local api_key db_password
  local recriar=false

  if [[ ! -f "$ENV_FILE" ]]; then
    log INFO "Arquivo .env nao existe - gerando automaticamente"
    recriar=true
  elif grep -qE '^(API_KEY|DB_PASSWORD)=CHANGE-ME' "$ENV_FILE"; then
    log INFO "Arquivo .env contem placeholders de credenciais - regenerando"
    recriar=true
  fi

  if [[ "$recriar" == "true" ]]; then
    api_key="$(gerar_credencial 32)"
    db_password="$(gerar_credencial 24)"

    [[ "${#api_key}" -ge "$MIN_API_KEY_LENGTH" ]] \
      || die "API_KEY gerada com tamanho insuficiente: ${#api_key}"

    cp "$ENV_EXAMPLE" "$ENV_FILE"

    sed -i "s|^API_KEY=.*|API_KEY=${api_key}|" "$ENV_FILE"
    sed -i "s|^DB_PASSWORD=.*|DB_PASSWORD=${db_password}|" "$ENV_FILE"
    sed -i "s|^ENVIRONMENT=.*|ENVIRONMENT=${ENVIRONMENT_MODE}|" "$ENV_FILE"

    chmod 0600 "$ENV_FILE"
    chown root:root "$ENV_FILE"

    salvar_credenciais_arquivo "$api_key" "$db_password"

    log OK "Credenciais geradas e salvas em ${CREDS_FILE} (modo 0400)"
    log INFO "DN_* permanecem vazios — identidade da CA via wizard no frontend"

    unset api_key db_password
  fi

  validar_env_file
}

validar_env_file() {
  log INFO "Validando .env..."

  [[ -f "$ENV_FILE" ]] || die "Arquivo .env nao encontrado"

  grep -qE '^(API_KEY|DB_PASSWORD)=CHANGE-ME' "$ENV_FILE" \
    && die ".env ainda contem placeholders em API_KEY ou DB_PASSWORD"

  local api_key db_password environment

  api_key="$(grep "^API_KEY=" "$ENV_FILE" | cut -d= -f2-)"
  db_password="$(grep "^DB_PASSWORD=" "$ENV_FILE" | cut -d= -f2-)"
  environment="$(grep "^ENVIRONMENT=" "$ENV_FILE" | cut -d= -f2-)"

  [[ -n "$api_key" ]] || die "API_KEY nao definida em .env"
  [[ "${#api_key}" -ge "$MIN_API_KEY_LENGTH" ]] \
    || die "API_KEY tem ${#api_key} caracteres (minimo: ${MIN_API_KEY_LENGTH})"

  [[ -n "$db_password" ]] || die "DB_PASSWORD nao definida em .env"
  [[ "${#db_password}" -ge 12 ]] \
    || die "DB_PASSWORD muito curta (minimo: 12 caracteres)"

  [[ "$environment" == "production" ]] \
    || log WARN "ENVIRONMENT=${environment:-development} (recomendado: production)"

  unset api_key db_password environment

  log OK ".env validado"
}

# ===== Operações Docker =====

compose() {
  docker compose \
    --project-directory "$PROJECT_DIR" \
    --env-file "$ENV_FILE" \
    -f "$COMPOSE_FILE" \
    "$@"
}

criar_network_monitoring() {
  log INFO "Verificando network ${MONITORING_NETWORK}..."

  if docker network ls --format '{{.Name}}' | grep -q "^${MONITORING_NETWORK}$"; then
    log OK "Network ${MONITORING_NETWORK} ja existe"
    return 0
  fi

  docker network create "$MONITORING_NETWORK" >/dev/null \
    || die "Falha ao criar network ${MONITORING_NETWORK}"

  log OK "Network ${MONITORING_NETWORK} criada"
}

parar_stack_anterior() {
  log INFO "Verificando stack anterior..."

  if [[ "$PRESERVE_DATA" == "true" ]]; then
    log WARN "PRESERVE_DATA=true: stack nao sera removido (apenas restart)"
    return 0
  fi

  if ! compose ps -q 2>/dev/null | grep -q .; then
    log OK "Nenhum stack anterior em execucao"
    return 0
  fi

  log INFO "Parando stack anterior..."
  compose down >/dev/null 2>&1 || die "Falha ao parar stack anterior"

  log OK "Stack anterior parado"
}

build_imagens() {
  if [[ "$SKIP_BUILD" == "true" ]]; then
    log WARN "SKIP_BUILD=true: build pulado"
    return 0
  fi

  log INFO "Construindo imagens Docker (5-10 minutos)..."

  local build_args=()
  [[ "$NO_CACHE" == "true" ]] && build_args+=("--no-cache")

  compose build "${build_args[@]}" \
    || die "Falha no build das imagens"

  log OK "Build concluido"
}

subir_stack() {
  log INFO "Subindo stack..."

  compose up -d \
    || die "Falha ao subir stack"

  log OK "Stack iniciado"
}

# ===== Validação Pós-Deploy =====

aguardar_health() {
  log INFO "Aguardando API responder (timeout: ${HEALTH_CHECK_TIMEOUT}s)..."

  local elapsed=0
  local http_code=""
  local db_status=""

  while [[ "$elapsed" -lt "$HEALTH_CHECK_TIMEOUT" ]]; do
    http_code="$(curl -s -o /dev/null -w "%{http_code}" --max-time 5 \
      "http://${API_HOST}:${API_PORT}/health" 2>/dev/null || echo "000")"

    if [[ "$http_code" == "200" || "$http_code" == "503" ]]; then
      db_status="$(curl -fsS --max-time 5 "http://${API_HOST}:${API_PORT}/health" 2>/dev/null \
        | jq -r '.checks.database' 2>/dev/null || echo "unknown")"
      if [[ "$db_status" == "ok" ]]; then
        log OK "API respondendo com database=ok (apos ${elapsed}s)"
        return 0
      fi
    fi

    sleep "$HEALTH_CHECK_INTERVAL"
    elapsed=$((elapsed + HEALTH_CHECK_INTERVAL))
  done

  die "API nao respondeu em ${HEALTH_CHECK_TIMEOUT}s. Verifique: docker compose logs ca-api"
}

validar_health_checks() {
  log INFO "Validando health checks..."

  local response db_status fs_status openssl_status overall setup_initialized

  response="$(curl -fsS --max-time 5 "http://${API_HOST}:${API_PORT}/health" 2>/dev/null)" \
    || die "Falha ao consultar /health"

  overall="$(echo "$response" | jq -r '.status' 2>/dev/null || echo "unknown")"
  db_status="$(echo "$response" | jq -r '.checks.database' 2>/dev/null || echo "unknown")"
  fs_status="$(echo "$response" | jq -r '.checks.ca_filesystem' 2>/dev/null || echo "unknown")"
  openssl_status="$(echo "$response" | jq -r '.checks.openssl' 2>/dev/null || echo "unknown")"

  [[ "$db_status" == "ok" ]] || die "Database check: ${db_status}"
  [[ "$fs_status" == "ok" ]] || die "CA filesystem check: ${fs_status}"
  [[ "$openssl_status" == "ok" ]] || die "OpenSSL check: ${openssl_status}"

  setup_initialized="$(curl -fsS --max-time 5 \
    "http://${API_HOST}:${API_PORT}/api/v1/setup/status" 2>/dev/null \
    | jq -r '.initialized' 2>/dev/null || echo "unknown")"

  if [[ "$overall" == "healthy" ]]; then
    log OK "Health checks: database=ok, ca_filesystem=ok, openssl=ok"
    if [[ "$setup_initialized" == "true" ]]; then
      log OK "CA ja inicializada"
    else
      log WARN "Stack pronto — complete o wizard em http://${API_HOST}:${FRONTEND_PORT}"
    fi
    return 0
  fi

  die "API status: ${overall} (esperado: healthy com database/ca_filesystem/openssl ok)"
}

validar_containers() {
  log INFO "Validando containers..."

  local total running unhealthy

  total="$(compose ps -q | wc -l)"
  running="$(compose ps --format json 2>/dev/null | jq -s '[.[] | select(.State == "running")] | length' 2>/dev/null || echo "0")"
  unhealthy="$(compose ps --format json 2>/dev/null | jq -s '[.[] | select(.Health == "unhealthy")] | length' 2>/dev/null || echo "0")"

  [[ "$total" -gt 0 ]] || die "Nenhum container em execucao"
  [[ "$running" -ge 8 ]] || die "Apenas ${running}/${total} containers em execucao"
  [[ "$unhealthy" -eq 0 ]] || die "${unhealthy} containers em estado unhealthy"

  log OK "Containers: ${running}/${total} em execucao, 0 unhealthy"
}

# ===== Status Final =====

mostrar_status() {
  log INFO "Status dos containers:"
  echo ""
  compose ps
  echo ""
}

mostrar_resumo() {
  local server_ip setup_initialized

  server_ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  [[ -z "$server_ip" ]] && server_ip="localhost"

  setup_initialized="$(curl -fsS --max-time 5 \
    "http://${API_HOST}:${API_PORT}/api/v1/setup/status" 2>/dev/null \
    | jq -r '.initialized' 2>/dev/null || echo "unknown")"

  echo ""
  echo "================================================================"
  echo "  DEPLOY CONCLUIDO - xroad-ca-stack ${STACK_VERSION}"
  echo "================================================================"
  echo ""
  if [[ "$setup_initialized" != "true" ]]; then
    echo "  PROXIMO PASSO (obrigatorio na 1a execucao):"
    echo "    1. Abra http://${server_ip}:${FRONTEND_PORT}"
    echo "    2. Preencha o wizard (nome da organizacao / cliente)"
    echo "    3. Faca login com a API_KEY do .env ou ${CREDS_FILE}"
    echo ""
  fi
  echo "  Endpoints (locais):"
  echo "    API:       http://${API_HOST}:${API_PORT}"
  echo "    Frontend:  http://${API_HOST}:${FRONTEND_PORT}"
  echo "    Swagger:   http://${API_HOST}:${API_PORT}/docs"
  echo "    Health:    http://${API_HOST}:${API_PORT}/health"
  echo "    Metrics:   http://${API_HOST}:${API_PORT}/metrics"
  echo ""
  echo "  Acesso remoto (se firewall liberado):"
  echo "    Frontend:  http://${server_ip}:${FRONTEND_PORT}"
  echo "    API:       http://${server_ip}:${API_PORT}"
  echo ""
  echo "  Comandos uteis:"
  echo "    compose ps              # status"
  echo "    docker compose logs -f         # logs (todos)"
  echo "    docker compose logs -f ca-api  # logs (apenas API)"
  echo "    docker compose restart         # reiniciar"
  echo "    docker compose down            # parar"
  echo ""
  if [[ -f "$CREDS_FILE" ]]; then
    echo "  Credenciais geradas em: ${CREDS_FILE}"
    echo "  ATENCAO: Anote em local seguro e remova: rm ${CREDS_FILE}"
  else
    echo "  Credenciais: grep -E '^(API_KEY|DB_PASSWORD)=' ${ENV_FILE}"
  fi
  echo ""
  echo "  Nota: .env e obrigatorio (API_KEY + DB_PASSWORD). DN_* sao opcionais"
  echo "        — use o wizard no frontend se deixar DN_* vazios."
  echo ""
  echo "  Log do deploy: ${LOG_FILE}"
  echo "================================================================"
}

# ===== main =====

main() {
  # 1. Checagens de pre-requisito
  require_root
  validar_ubuntu
  check_disk_ram
  check_dependencies
  check_docker
  check_project_dir
  check_portas_disponiveis

  log INFO "Inicio do deploy: xroad-ca-stack ${STACK_VERSION}"

  # 2. Configuracao de ambiente
  configurar_env_file
  criar_network_monitoring

  # 3. Deploy
  parar_stack_anterior
  build_imagens
  subir_stack

  # 4. Validacao pos-deploy
  aguardar_health
  validar_health_checks
  validar_containers

  # 5. Finalizacao
  mostrar_status
  mostrar_resumo

  log OK "Deploy concluido"
}

main "$@"
