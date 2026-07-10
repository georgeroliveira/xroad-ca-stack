#!/bin/bash
# xroad-ca.sh | georgeroliveira | MIT
# Ubuntu 24.04+ LTS (x86_64) | X-Road Test CA Docker Stack | operacao

set -euo pipefail
set -o errtrace
umask 027

# ===== Constantes =====

declare -r SCRIPT_VERSION="1.0.0"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
declare -r PROJECT_DIR="${SCRIPT_DIR}"
declare -r ENV_FILE="${PROJECT_DIR}/.env"
declare -r COMPOSE_FILE="${PROJECT_DIR}/docker-compose.yml"
declare -r BACKUP_DIR="${PROJECT_DIR}/backups"

declare -r API_HOST="localhost"
declare -r API_PORT="8888"
declare -r FRONTEND_PORT="3001"

declare -r LOG_FILE="/var/log/xroad-ca-operacao.log"

declare -r SERVICOS_VALIDOS="ca ca-api ca-db frontend nginx ocsp tsa acme crl-updater backup"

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

# ===== Checagens =====

require_root() {
  [[ "$(id -u)" -eq 0 ]] || die "Execute como root: sudo $0 $*"
}

check_project_dir() {
  [[ -d "$PROJECT_DIR" ]] || die "Diretorio nao encontrado: $PROJECT_DIR"
  [[ -f "$COMPOSE_FILE" ]] || die "docker-compose.yml nao encontrado"
  cd "$PROJECT_DIR" || die "Falha ao entrar em $PROJECT_DIR"
}

check_servico_valido() {
  local servico="$1"
  echo "$SERVICOS_VALIDOS" | grep -qw "$servico" \
    || die "Servico invalido: $servico. Validos: $SERVICOS_VALIDOS"
}

check_stack_rodando() {
  docker compose ps -q 2>/dev/null | grep -q . \
    || die "Stack nao esta rodando. Execute: $0 up"
}

# ===== Subcomandos =====

cmd_status() {
  log INFO "Status do stack:"
  echo ""
  docker compose ps
  echo ""

  log INFO "Recursos consumidos:"
  echo ""
  docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}" \
    $(docker compose ps -q 2>/dev/null) 2>/dev/null || true
  echo ""

  log INFO "Health check da API:"
  local response
  response="$(curl -fsS --max-time 5 "http://${API_HOST}:${API_PORT}/health" 2>/dev/null || echo '{"status":"unreachable"}')"
  echo "$response" | jq . 2>/dev/null || echo "$response"
}

cmd_up() {
  log INFO "Subindo stack..."
  docker compose up -d
  log OK "Stack iniciado"
  cmd_status
}

cmd_down() {
  log WARN "Parando stack (dados sao mantidos)..."
  docker compose down
  log OK "Stack parado"
}

cmd_restart() {
  local servico="${1:-}"

  if [[ -z "$servico" ]]; then
    log INFO "Reiniciando todo o stack..."
    docker compose restart
    log OK "Stack reiniciado"
  else
    check_servico_valido "$servico"
    log INFO "Reiniciando servico: $servico"
    docker compose restart "$servico"
    log OK "Servico $servico reiniciado"
  fi

  sleep 3
  cmd_status
}

cmd_rebuild() {
  local servico="${1:-}"

  [[ -n "$servico" ]] || die "Uso: $0 rebuild <servico>. Validos: $SERVICOS_VALIDOS"
  check_servico_valido "$servico"

  log INFO "Rebuild do servico: $servico"
  docker compose build --no-cache "$servico" \
    || die "Falha no rebuild de $servico"

  log INFO "Recriando container..."
  docker compose up -d "$servico" \
    || die "Falha ao subir $servico"

  log OK "Rebuild de $servico concluido"
  sleep 3
  docker compose ps "$servico"
}

cmd_logs() {
  local servico="${1:-}"
  local linhas="${2:-100}"

  if [[ -z "$servico" ]]; then
    log INFO "Logs de todos servicos (ultimas ${linhas} linhas, Ctrl+C para sair)..."
    docker compose logs -f --tail="$linhas"
  else
    check_servico_valido "$servico"
    log INFO "Logs de $servico (ultimas ${linhas} linhas, Ctrl+C para sair)..."
    docker compose logs -f --tail="$linhas" "$servico"
  fi
}

cmd_update() {
  log INFO "Atualizando stack via git pull..."

  local branch_atual
  branch_atual="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo 'unknown')"
  log INFO "Branch atual: $branch_atual"

  local commit_antes
  commit_antes="$(git rev-parse HEAD 2>/dev/null || echo 'unknown')"

  git pull origin "$branch_atual" || die "Falha no git pull"

  local commit_depois
  commit_depois="$(git rev-parse HEAD 2>/dev/null || echo 'unknown')"

  if [[ "$commit_antes" == "$commit_depois" ]]; then
    log OK "Stack ja esta atualizado (sem mudancas)"
    return 0
  fi

  log INFO "Mudancas detectadas: ${commit_antes:0:7} -> ${commit_depois:0:7}"

  local arquivos_alterados
  arquivos_alterados="$(git diff --name-only "$commit_antes" "$commit_depois" 2>/dev/null || echo '')"

  log INFO "Arquivos alterados:"
  echo "$arquivos_alterados" | sed 's/^/    /'
  echo ""

  local rebuild_frontend=false
  local rebuild_api=false
  local rebuild_ca=false

  echo "$arquivos_alterados" | grep -q "^frontend/" && rebuild_frontend=true
  echo "$arquivos_alterados" | grep -qE "^api/|^docker-compose.yml" && rebuild_api=true
  echo "$arquivos_alterados" | grep -qE "^ca/|^docker-compose.yml" && rebuild_ca=true

  if [[ "$rebuild_frontend" == "true" ]]; then
    log INFO "Detectada mudanca em frontend/, rebuild necessario"
    cmd_rebuild frontend
  fi

  if [[ "$rebuild_api" == "true" ]]; then
    log INFO "Detectada mudanca em api/, rebuild necessario"
    cmd_rebuild ca-api
  fi

  if [[ "$rebuild_ca" == "true" ]]; then
    log INFO "Detectada mudanca em ca/, rebuild necessario"
    cmd_rebuild ca
  fi

  if [[ "$rebuild_frontend" == "false" && "$rebuild_api" == "false" && "$rebuild_ca" == "false" ]]; then
    log WARN "Nenhuma mudanca detectada que requer rebuild"
    log INFO "Reiniciando stack para garantir consistencia..."
    docker compose restart
  fi

  log OK "Update concluido"
}

cmd_backup() {
  log INFO "Criando backup do banco de dados..."

  mkdir -p "$BACKUP_DIR"

  local timestamp
  timestamp="$(date +%Y%m%d-%H%M%S)"

  local backup_file="${BACKUP_DIR}/ca-db-${timestamp}.sql"

  docker compose exec -T ca-db pg_dump -U ca_user ca_db > "$backup_file" \
    || die "Falha no backup do PostgreSQL"

  local backup_size
  backup_size="$(du -h "$backup_file" | cut -f1)"

  chmod 0640 "$backup_file"
  chown root:root "$backup_file"

  log OK "Backup criado: $backup_file ($backup_size)"

  log INFO "Backups existentes:"
  ls -lht "$BACKUP_DIR" | head -10
}

cmd_health() {
  log INFO "Health check completo..."

  local response status
  response="$(curl -fsS --max-time 5 "http://${API_HOST}:${API_PORT}/health" 2>/dev/null)" \
    || die "API nao respondeu"

  status="$(echo "$response" | jq -r '.status' 2>/dev/null || echo 'unknown')"

  echo ""
  echo "$response" | jq . 2>/dev/null || echo "$response"
  echo ""

  [[ "$status" == "healthy" ]] || die "Status: $status (esperado: healthy)"

  log OK "API healthy"
}

cmd_stats() {
  log INFO "Estatisticas da CA..."

  local api_key response
  api_key="$(grep "^API_KEY=" "$ENV_FILE" 2>/dev/null | cut -d= -f2-)"
  [[ -n "$api_key" ]] || die "API_KEY nao encontrada em $ENV_FILE"

  response="$(curl -fsS -H "X-API-Key: $api_key" --max-time 5 \
    "http://${API_HOST}:${API_PORT}/api/v1/stats" 2>/dev/null)" \
    || die "Falha ao consultar stats"

  echo ""
  echo "$response" | jq . 2>/dev/null || echo "$response"
  echo ""
}

cmd_shell() {
  local servico="${1:-ca-api}"
  check_servico_valido "$servico"

  log INFO "Abrindo shell em $servico..."
  docker compose exec "$servico" /bin/bash 2>/dev/null \
    || docker compose exec "$servico" /bin/sh
}

cmd_clean() {
  log WARN "Limpeza completa do Docker (CUIDADO)"
  log WARN "Sera removido:"
  log WARN "  - Imagens nao usadas"
  log WARN "  - Containers parados"
  log WARN "  - Networks orfas"
  log WARN "  - Build cache"
  log WARN "Volumes com dados serao MANTIDOS"
  echo ""

  read -r -p "Continuar? (s/N): " confirm
  [[ "$confirm" =~ ^[sS]$ ]] || { log INFO "Operacao cancelada"; return 0; }

  docker system prune -f
  docker image prune -f

  log OK "Limpeza concluida"

  log INFO "Espaco em disco:"
  docker system df
}

cmd_help() {
  cat <<EOF
xroad-ca.sh ${SCRIPT_VERSION} - Operacao do stack X-Road CA

Uso:
  $0 <comando> [argumentos]

Comandos disponiveis:

  STATUS E DIAGNOSTICO
    status              Status dos containers + recursos + health
    health              Health check detalhado da API
    stats               Estatisticas (total certificados, etc)
    logs [servico] [n]  Logs em tempo real (default: 100 linhas, todos servicos)

  CICLO DE VIDA
    up                  Subir stack (docker compose up -d)
    down                Parar stack (mantem dados)
    restart [servico]   Reiniciar tudo ou apenas um servico

  ATUALIZACOES
    rebuild <servico>   Rebuild + recriar 1 servico (--no-cache)
    update              Git pull + rebuild automatico do que mudou

  MANUTENCAO
    backup              Backup do PostgreSQL em ${BACKUP_DIR}
    shell [servico]     Shell interativo em container (default: ca-api)
    clean               Limpeza Docker (mantem volumes/dados)

  AJUDA
    help, --help, -h    Esta ajuda

Servicos validos:
${SERVICOS_VALIDOS}

Exemplos:
  sudo $0 status
  sudo $0 logs ca-api
  sudo $0 logs ca-api 500
  sudo $0 rebuild frontend
  sudo $0 restart
  sudo $0 update
  sudo $0 backup
  sudo $0 shell ca-api

Logs deste script: ${LOG_FILE}
Documentacao: ${PROJECT_DIR}/MANUAL.md
EOF
}

# ===== main =====

main() {
  local cmd="${1:-help}"
  shift || true

  case "$cmd" in
    status)
      require_root
      check_project_dir
      cmd_status "$@"
      ;;
    health)
      check_project_dir
      cmd_health "$@"
      ;;
    stats)
      require_root
      check_project_dir
      cmd_stats "$@"
      ;;
    logs)
      require_root
      check_project_dir
      cmd_logs "$@"
      ;;
    up|start)
      require_root
      check_project_dir
      cmd_up "$@"
      ;;
    down|stop)
      require_root
      check_project_dir
      cmd_down "$@"
      ;;
    restart)
      require_root
      check_project_dir
      check_stack_rodando
      cmd_restart "$@"
      ;;
    rebuild)
      require_root
      check_project_dir
      cmd_rebuild "$@"
      ;;
    update|pull)
      require_root
      check_project_dir
      cmd_update "$@"
      ;;
    backup)
      require_root
      check_project_dir
      check_stack_rodando
      cmd_backup "$@"
      ;;
    shell|exec)
      require_root
      check_project_dir
      check_stack_rodando
      cmd_shell "$@"
      ;;
    clean|prune)
      require_root
      cmd_clean "$@"
      ;;
    help|--help|-h)
      cmd_help
      ;;
    *)
      log ERRO "Comando desconhecido: $cmd"
      echo ""
      cmd_help
      exit 1
      ;;
  esac
}

main "$@"