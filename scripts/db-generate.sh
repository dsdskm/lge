#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

read_config() {
  local key="$1"
  local fallback="$2"
  local value="${!key:-}"
  if [[ -z "$value" && -f "$repo_root/.env" ]]; then
    value="$(node --env-file="$repo_root/.env" -e 'process.stdout.write(process.env[process.argv[1]] ?? "")' "$key")"
  fi
  printf '%s' "${value:-$fallback}"
}

if ! command -v psql >/dev/null 2>&1; then
  echo "psql is required to generate seed data." >&2
  exit 1
fi

db_host="$(read_config POSTGRES_HOST 127.0.0.1)"
db_port="$(read_config POSTGRES_PORT 5432)"
db_name="$(read_config POSTGRES_DB workflow_portal)"
db_user="$(read_config POSTGRES_USER "$(id -un)")"
db_password="$(read_config POSTGRES_PASSWORD "")"

export PGHOST="$db_host" PGPORT="$db_port" PGUSER="$db_user" PGDATABASE="$db_name"
if [[ -n "$db_password" ]]; then
  export PGPASSWORD="$db_password"
fi

psql --set=ON_ERROR_STOP=1 <<'SQL'
INSERT INTO agent_catalog
  (id, stage_id, name, description, base_url, execution_path, is_builtin)
VALUES
  ('planning', 'planning', '기획 Agent', '요구사항을 구조화하고 설계 입력과 검증 기준을 정리합니다.', 'http://127.0.0.1:4324', '/plan', TRUE),
  ('design', 'design', '설계 Agent', '로봇 치수와 설계 브리프로 primitive URDF를 생성합니다.', 'http://127.0.0.1:4321', '/design', TRUE),
  ('simulation', 'model-simulation', '모델/시뮬 Agent', 'URDF 모델을 바탕으로 2D 차동구동 운동학을 계산합니다.', 'http://127.0.0.1:4323', '/simulate', TRUE),
  ('implementation', 'implementation', '구현 Agent', 'URDF에서 ROS 2 구동 패키지 초안과 설정 파일을 생성합니다.', 'http://127.0.0.1:4325', '/implement', TRUE),
  ('validation', 'validation', '검증 Agent', 'URDF 링크·조인트 구조와 운동학 트리를 검사합니다.', 'http://127.0.0.1:4322', '/validate', TRUE)
ON CONFLICT (id) DO UPDATE SET
  stage_id = EXCLUDED.stage_id,
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  base_url = EXCLUDED.base_url,
  execution_path = EXCLUDED.execution_path,
  is_builtin = EXCLUDED.is_builtin,
  updated_at = NOW();

INSERT INTO agent_settings (agent_id, settings) VALUES
  ('planning', '{"outputLanguage":"ko","detailLevel":"detailed"}'::jsonb),
  ('design', '{"engine":"claude-cli"}'::jsonb),
  ('simulation', '{"durationSec":8,"linearVelocity":0.25,"angularVelocity":0.1,"timeStep":0.1}'::jsonb),
  ('implementation', '{"packageSuffix":"bringup","rosDistro":"jazzy"}'::jsonb),
  ('validation', '{"strictness":"standard"}'::jsonb)
ON CONFLICT (agent_id) DO NOTHING;

INSERT INTO skill_catalog
  (id, name, description, kind, base_url, execution_path, http_method, input_schema, output_schema, mapping)
VALUES
  (
    'planning-to-design',
    '기획 → 설계 변환',
    '기획 Agent 출력을 설계 Agent가 받는 requirements 형식으로 변환합니다.',
    'mapping',
    NULL,
    NULL,
    'POST',
    '{"type":"object"}',
    '{"type":"object","properties":{"requirements":{"type":"object"}}}',
    '[{"target":"requirements","source":"steps.planning-agent.requirements"}]'::jsonb
  ),
  (
    'design-to-simulation',
    '설계 → 시뮬레이션 변환',
    '설계 URDF와 시뮬레이션 시나리오를 묶어 시뮬레이션 입력을 구성합니다.',
    'mapping',
    NULL,
    NULL,
    'POST',
    '{"type":"object"}',
    '{"type":"object"}',
    '[{"target":"urdf","source":"steps.design-agent.urdf"},{"target":"scenario","source":"input.scenario"}]'::jsonb
  ),
  (
    'design-validation-rest',
    '설계 검증 API',
    '외부 검증 REST 엔드포인트를 호출하는 예제 Skill입니다.',
    'rest',
    'http://127.0.0.1:4310',
    '/health',
    'GET',
    '{"type":"object"}',
    '{"type":"object"}',
    '[]'::jsonb
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  kind = EXCLUDED.kind,
  base_url = EXCLUDED.base_url,
  execution_path = EXCLUDED.execution_path,
  http_method = EXCLUDED.http_method,
  input_schema = EXCLUDED.input_schema,
  output_schema = EXCLUDED.output_schema,
  mapping = EXCLUDED.mapping,
  updated_at = NOW();

INSERT INTO workflows
  (id, name, description, status, definition)
SELECT
  '11111111-1111-4111-8111-111111111111',
  '로봇 개발 기본 Workflow',
  '기획, 설계, 시뮬레이션, 구현, 검증 순서의 기본 예제입니다.',
  'active',
  '{
    "stages": [
      {"id":"planning","name":"기획","nodes":[{"id":"planning-agent","kind":"agent","agent":"planning","inputMappings":[]},{"id":"planning-to-design","kind":"skill","skill":"planning-to-design","mappings":[{"target":"requirements","source":"steps.planning-agent.requirements"}]}],"knowledgeAgentIds":[]},
      {"id":"design","name":"설계","nodes":[{"id":"design-agent","kind":"agent","agent":"design","inputMappings":[{"target":"requirements","source":"steps.planning-to-design.requirements"}]}],"knowledgeAgentIds":[]},
      {"id":"model-simulation","name":"모델/시뮬","nodes":[{"id":"design-to-simulation","kind":"skill","skill":"design-to-simulation","mappings":[{"target":"urdf","source":"steps.design-agent.urdf"},{"target":"scenario","source":"input.scenario"}]},{"id":"simulation-agent","kind":"agent","agent":"simulation","inputMappings":[{"target":"urdf","source":"steps.design-to-simulation.urdf"},{"target":"scenario","source":"steps.design-to-simulation.scenario"}]}],"knowledgeAgentIds":[]},
      {"id":"implementation","name":"구현","nodes":[{"id":"implementation-agent","kind":"agent","agent":"implementation","inputMappings":[{"target":"urdf","source":"steps.design-agent.urdf"},{"target":"requirements","source":"steps.planning-agent.requirements"}]}],"knowledgeAgentIds":[]},
      {"id":"validation","name":"검증","nodes":[{"id":"validation-agent","kind":"agent","agent":"validation","inputMappings":[{"target":"urdf","source":"steps.design-agent.urdf"}]}],"knowledgeAgentIds":[]}
    ]
  }'::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM workflows WHERE id = '11111111-1111-4111-8111-111111111111'
);
SQL

echo "Seed data generated in PostgreSQL database '$db_name'."
