#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

ENV_FILE="$ROOT_DIR/.env"
DB_NAME="${1:-ax_portal}"
DB_USER="${2:-ax_portal}"
VOLUME_NAME="ax-portal-postgres-data"
CONTAINER_NAME="ax-portal-postgres"
ENV_TMP=""

die() {
  echo "Error: $*" >&2
  exit 1
}

read_env_value() {
  local key="$1"
  awk -F= -v key="$key" '$1 == key { sub(/^[^=]*=/, ""); print; exit }' "$ENV_FILE"
}

if [[ $# -gt 2 ]]; then
  die "Usage: $0 [database_name] [database_user]"
fi

if [[ ! "$DB_NAME" =~ ^[a-z_][a-z0-9_]{0,62}$ ]]; then
  die "Database name must use lowercase letters, digits and underscores."
fi

if [[ ! "$DB_USER" =~ ^[a-z_][a-z0-9_]{0,62}$ ]]; then
  die "Database user must use lowercase letters, digits and underscores."
fi

if [[ ! -f "$ENV_FILE" || ! -w "$ENV_FILE" ]]; then
  die "A writable .env file is required in $ROOT_DIR. Copy .env.example to .env first."
fi

command -v docker >/dev/null 2>&1 || die "Docker is required to run the PostgreSQL container."
command -v openssl >/dev/null 2>&1 || die "OpenSSL is required to generate a database password."
docker info >/dev/null 2>&1 || die "Docker is not running or the current user cannot access it."

if docker volume inspect "$VOLUME_NAME" >/dev/null 2>&1; then
  CONFIGURED_DB="$(read_env_value POSTGRES_DB)"
  CONFIGURED_USER="$(read_env_value POSTGRES_USER)"
  DB_PASSWORD="$(read_env_value POSTGRES_PASSWORD)"

  [[ "$CONFIGURED_DB" == "$DB_NAME" ]] ||
    die "Volume '$VOLUME_NAME' already exists with different database settings. Its data was left untouched."
  [[ "$CONFIGURED_USER" == "$DB_USER" ]] ||
    die "Volume '$VOLUME_NAME' already exists with different database settings. Its data was left untouched."
  [[ -n "$DB_PASSWORD" ]] ||
    die "Volume '$VOLUME_NAME' already exists, but POSTGRES_PASSWORD is empty in .env. Restore its original credentials."
else
  DB_PASSWORD="$(openssl rand -hex 32)"
fi

ENV_TMP="$(mktemp "$ROOT_DIR/.env.setup.XXXXXX")"
trap 'if [[ -n "${ENV_TMP:-}" ]]; then rm -f "$ENV_TMP"; fi' EXIT

DB_NAME="$DB_NAME" \
DB_USER="$DB_USER" \
DB_PASSWORD="$DB_PASSWORD" \
CONTAINER_POSTGRES_HOST="$CONTAINER_NAME" \
awk '
  BEGIN {
    values["POSTGRES_DB"] = ENVIRON["DB_NAME"]
    values["POSTGRES_USER"] = ENVIRON["DB_USER"]
    values["POSTGRES_PASSWORD"] = ENVIRON["DB_PASSWORD"]
    values["CONTAINER_POSTGRES_HOST"] = ENVIRON["CONTAINER_POSTGRES_HOST"]
  }
  {
    key = $0
    sub(/^[[:space:]]*/, "", key)
    if (key ~ /^[A-Za-z_][A-Za-z0-9_]*=/) {
      sub(/=.*/, "", key)
      if (key in values) {
        print key "=" values[key]
        seen[key] = 1
        next
      }
    }
    print
  }
  END {
    for (key in values) {
      if (!(key in seen)) print key "=" values[key]
    }
  }
' "$ENV_FILE" > "$ENV_TMP"

chmod 600 "$ENV_TMP"
mv "$ENV_TMP" "$ENV_FILE"
ENV_TMP=""

docker compose up -d "$CONTAINER_NAME"

for ((attempt = 0; attempt < 90; attempt++)); do
  HEALTH_STATUS="$(
    docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}missing{{end}}' "$CONTAINER_NAME" 2>/dev/null || true
  )"
  if [[ "$HEALTH_STATUS" == "healthy" ]]; then
    echo "Database container '$CONTAINER_NAME' is healthy."
    echo "Database '$DB_NAME' and role '$DB_USER' are configured."
    echo "Credentials were written to .env (mode 600); the password was not printed."
    echo "Next, run: ./run-container.sh"
    exit 0
  fi
  sleep 1
done

die "Container '$CONTAINER_NAME' did not become healthy. Check: docker compose logs $CONTAINER_NAME"
