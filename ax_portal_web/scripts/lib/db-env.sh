#!/usr/bin/env bash
# 직접 실행하지 않는다. scripts/db-generate-*.sh 가 source 해서 쓴다.
# 설정 우선순위: 환경변수 > .env > 기본값.

db_repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

read_config() {
  local key="$1"
  local fallback="$2"
  local value="${!key:-}"
  if [[ -z "$value" && -f "$db_repo_root/.env" ]]; then
    value="$(node --env-file="$db_repo_root/.env" -e 'process.stdout.write(process.env[process.argv[1]] ?? "")' "$key")"
  fi
  printf '%s' "${value:-$fallback}"
}

# PG* 환경변수를 설정하고 DB_NAME 을 채운다.
load_db_config() {
  if ! command -v psql >/dev/null 2>&1; then
    echo "psql is required to generate seed data." >&2
    exit 1
  fi

  local db_host db_port db_user db_password
  db_host="$(read_config POSTGRES_HOST 127.0.0.1)"
  db_port="$(read_config POSTGRES_PORT 5432)"
  DB_NAME="$(read_config POSTGRES_DB workflow_portal)"
  db_user="$(read_config POSTGRES_USER "$(id -un)")"
  db_password="$(read_config POSTGRES_PASSWORD "")"

  if [[ ! "$DB_NAME" =~ ^[A-Za-z_][A-Za-z0-9_]{0,62}$ ]]; then
    echo "POSTGRES_DB must be a PostgreSQL identifier (letters, digits and underscores)." >&2
    exit 1
  fi

  export PGHOST="$db_host" PGPORT="$db_port" PGUSER="$db_user" PGDATABASE="$DB_NAME"
  if [[ -n "$db_password" ]]; then
    export PGPASSWORD="$db_password"
  fi
}

# 필요한 테이블이 모두 있는지 확인한다. 없으면 스키마부터 만들라고 안내하고 종료한다.
require_tables() {
  local table
  for table in "$@"; do
    if [[ "$(psql --dbname="$DB_NAME" --tuples-only --no-align --command="SELECT to_regclass('$table') IS NOT NULL")" != "t" ]]; then
      echo "Table '$table' does not exist in '$DB_NAME'. Run scripts/db-generate-all.sh first." >&2
      exit 1
    fi
  done
}
