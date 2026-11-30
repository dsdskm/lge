#!/usr/bin/env bash
# 기본 Skill(skill_catalog)을 넣는다. 여러 번 실행해도 안전하다.
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib/db-env.sh"
load_db_config
require_tables skill_catalog

psql --set=ON_ERROR_STOP=1 --quiet <<'SQL'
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
SQL

echo "Skill seed data generated in PostgreSQL database '$DB_NAME'."
