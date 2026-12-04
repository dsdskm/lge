#!/usr/bin/env bash
# 기본 Workflow(로봇 개발 기본 Workflow)를 넣는다. 이미 있으면 건너뛴다.
# Workflow 가 참조하는 Agent/Skill ID 는 db-generate-agent.sh, db-generate-skill.sh 로 먼저 만든다.
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib/db-env.sh"
load_db_config
require_tables workflows

psql --set=ON_ERROR_STOP=1 --quiet <<'SQL'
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

echo "Workflow seed data generated in PostgreSQL database '$DB_NAME'."
