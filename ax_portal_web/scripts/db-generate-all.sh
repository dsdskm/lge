#!/usr/bin/env bash
# 전체 초기화: DB를 지우고 다시 만든 뒤, API 스키마를 적용하고 Agent → Skill → Workflow 순서로 데이터를 넣는다.
set -euo pipefail

scripts_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$scripts_dir/lib/db-env.sh"
load_db_config

# 스키마는 API 코드(database.schema.ts)를 단일 출처로 쓴다.
api_dir="$db_repo_root/apps/api"
(cd "$api_dir" && pnpm build)
schema_module="$api_dir/dist/apps/api/src/database/database.schema.js"
schema_sql="$(
  node -e 'import(require("node:url").pathToFileURL(process.argv[1]).href).then((m) => process.stdout.write(m.databaseSchema))' "$schema_module"
)"

echo "Dropping and recreating database '$DB_NAME'..."
psql --set=ON_ERROR_STOP=1 --quiet --dbname=postgres \
  --command="DROP DATABASE IF EXISTS \"$DB_NAME\" WITH (FORCE)" \
  --command="CREATE DATABASE \"$DB_NAME\""

printf '%s' "$schema_sql" | psql --set=ON_ERROR_STOP=1 --quiet --dbname="$DB_NAME"

"$scripts_dir/db-generate-agent.sh"
"$scripts_dir/db-generate-skill.sh"
"$scripts_dir/db-generate-workflow.sh"

echo "All seed data generated in PostgreSQL database '$DB_NAME'."
