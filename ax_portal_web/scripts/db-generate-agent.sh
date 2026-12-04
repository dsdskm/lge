#!/usr/bin/env bash
# 기본 Agent 등록(agent_catalog)과 Agent 설정(agent_settings)을 넣는다. 여러 번 실행해도 안전하다.
set -euo pipefail

source "$(dirname "${BASH_SOURCE[0]}")/lib/db-env.sh"
load_db_config
require_tables agent_catalog agent_settings

psql --set=ON_ERROR_STOP=1 --quiet <<'SQL'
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
SQL

echo "Agent seed data generated in PostgreSQL database '$DB_NAME'."
