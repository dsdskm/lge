#!/usr/bin/env bash
# DB 전체 복원. 기존 DB를 강제 삭제(DROP)한 뒤 백업 파일로 다시 만든다.
# 사용: scripts/db-restore.sh [백업파일]   (생략 시 .data/backups 의 가장 최근 백업)
set -euo pipefail

scripts_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$scripts_dir/lib/db-env.sh"
load_db_config

backup_dir="$db_repo_root/.data/backups"
dump="${1:-}"
if [[ -z "$dump" ]]; then
  dump="$(ls -1t "$backup_dir"/*.dump 2>/dev/null | head -n 1 || true)"
fi
if [[ -z "$dump" || ! -f "$dump" ]]; then
  echo "Backup file not found. Usage: $0 <backup.dump>" >&2
  exit 1
fi

echo "Dropping and recreating database '$DB_NAME'..."
psql --set=ON_ERROR_STOP=1 --quiet --dbname=postgres \
  --command="DROP DATABASE IF EXISTS \"$DB_NAME\" WITH (FORCE)" \
  --command="CREATE DATABASE \"$DB_NAME\""

pg_restore --no-owner --no-acl --exit-on-error --dbname="$DB_NAME" "$dump"
echo "Restored '$DB_NAME' from: $dump"
