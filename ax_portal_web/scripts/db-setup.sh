#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

ENV_FILE="$ROOT_DIR/.env"
VOLUME_NAME="ax-portal-postgres-data"
CONTAINER_NAME="ax-portal-postgres"
KEEP_DATA=false

die() {
  echo "Error: $*" >&2
  exit 1
}

read_env_value() {
  node --input-type=module -e '
    import { readFileSync } from "node:fs";
    import { parseEnv } from "node:util";
    const values = parseEnv(readFileSync(process.argv[1], "utf8"));
    process.stdout.write(values[process.argv[2]] ?? "");
  ' "$ENV_FILE" "$1"
}

if [[ $# -eq 1 && "$1" == "--keep-data" ]]; then
  KEEP_DATA=true
elif [[ $# -ne 0 ]]; then
  die "Usage: $0 [--keep-data]. Without --keep-data, all portal database data is deleted."
fi

if [[ ! -f "$ENV_FILE" ]]; then
  die "A .env file is required in $ROOT_DIR. Copy .env.example to .env first."
fi

command -v node >/dev/null 2>&1 || die "Node.js is required to read .env."
command -v docker >/dev/null 2>&1 || die "Docker is required to run the PostgreSQL container."

DB_NAME="$(read_env_value POSTGRES_DB)"
DB_USER="$(read_env_value POSTGRES_USER)"
DB_PASSWORD="$(read_env_value POSTGRES_PASSWORD)"
DB_PORT="$(read_env_value POSTGRES_PORT)"

if [[ ! "$DB_NAME" =~ ^[a-z_][a-z0-9_]{0,62}$ ]]; then
  die "POSTGRES_DB in .env must use lowercase letters, digits and underscores."
fi

if [[ ! "$DB_USER" =~ ^[a-z_][a-z0-9_]{0,62}$ ]]; then
  die "POSTGRES_USER in .env must use lowercase letters, digits and underscores."
fi

if [[ -z "$DB_PASSWORD" ]]; then
  die "Set POSTGRES_PASSWORD in .env before running this script."
fi

docker info >/dev/null 2>&1 || die "Docker is not running or the current user cannot access it."

# Keep Compose's shell-variable precedence from overriding the selected .env credentials.
export POSTGRES_DB="$DB_NAME" POSTGRES_USER="$DB_USER" POSTGRES_PASSWORD="$DB_PASSWORD"
export POSTGRES_PORT="${DB_PORT:-5432}"
docker compose --env-file "$ENV_FILE" config --quiet

if [[ "$KEEP_DATA" == false ]]; then
  echo "WARNING: Deleting all data in '$CONTAINER_NAME' and volume '$VOLUME_NAME'."
  if docker container inspect "$CONTAINER_NAME" >/dev/null 2>&1; then
    docker container rm --force "$CONTAINER_NAME"
  fi
  if docker volume inspect "$VOLUME_NAME" >/dev/null 2>&1; then
    docker volume rm "$VOLUME_NAME"
  fi
fi

docker compose --env-file "$ENV_FILE" up -d "$CONTAINER_NAME"

for ((attempt = 0; attempt < 90; attempt++)); do
  HEALTH_STATUS="$(
    docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}missing{{end}}' "$CONTAINER_NAME" 2>/dev/null || true
  )"
  if [[ "$HEALTH_STATUS" == "healthy" ]]; then
    PGPASSWORD="$DB_PASSWORD" PGUSER="$DB_USER" PGDATABASE="$DB_NAME" \
      docker exec --env PGPASSWORD --env PGUSER --env PGDATABASE \
        --env PGCONNECT_TIMEOUT=5 "$CONTAINER_NAME" \
        psql --host 127.0.0.1 --no-password --command "SELECT 1" >/dev/null ||
      die "Database authentication failed with .env credentials. Restore the original credentials or run $0 without --keep-data to DELETE and recreate the portal database."
    echo "Database container '$CONTAINER_NAME' is healthy."
    echo "Database '$DB_NAME' and role '$DB_USER' are configured."
    echo "Using credentials from .env; .env was not modified."
    echo "Next, run: ./run-container.sh"
    exit 0
  fi
  sleep 1
done

die "Container '$CONTAINER_NAME' did not become healthy. Check: docker compose logs $CONTAINER_NAME"
