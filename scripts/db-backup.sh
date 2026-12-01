#!/usr/bin/env bash
# DB 전체 백업 (pg_dump custom format).
# 사용: scripts/db-backup.sh [출력파일]   (생략 시 .data/backups/<DB>-<시각>.dump)
set -euo pipefail

scripts_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$scripts_dir/lib/db-env.sh"
load_db_config

backup_dir="$db_repo_root/.data/backups"
mkdir -p "$backup_dir"
out="${1:-$backup_dir/$DB_NAME-$(date +%Y%m%d-%H%M%S).dump}"

pg_dump --format=custom --no-owner --no-acl --file="$out" "$DB_NAME"
echo "Backup created: $out"
