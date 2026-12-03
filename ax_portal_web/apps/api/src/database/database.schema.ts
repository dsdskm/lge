export const databaseSchema = `
  CREATE TABLE IF NOT EXISTS portal_users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL DEFAULT '',
    mail TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL DEFAULT '',
    department_code TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    profile JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_login_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY,
    resource_type TEXT NOT NULL,
    resource_id TEXT NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete', 'run')),
    actor_id TEXT NOT NULL,
    actor_profile JSONB NOT NULL,
    resource_snapshot JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS workflows (
    id UUID PRIMARY KEY,
    project_id UUID,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft'
      CHECK (status IN ('draft', 'active', 'archived')),
    version INTEGER NOT NULL DEFAULT 1,
    definition JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  ALTER TABLE workflows ALTER COLUMN project_id DROP NOT NULL;
  ALTER TABLE workflows
    ADD COLUMN IF NOT EXISTS definition JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public',
    ADD COLUMN IF NOT EXISTS created_by_id TEXT,
    ADD COLUMN IF NOT EXISTS updated_by_id TEXT;

  CREATE TABLE IF NOT EXISTS workflow_runs (
    id UUID PRIMARY KEY,
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    workflow_version INTEGER NOT NULL,
    status TEXT NOT NULL
      CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,
    error_summary TEXT,
    input JSONB NOT NULL DEFAULT '{}'::jsonb,
    output JSONB
  );

  ALTER TABLE workflow_runs
    ADD COLUMN IF NOT EXISTS input JSONB NOT NULL DEFAULT '{}'::jsonb;
  ALTER TABLE workflow_runs ADD COLUMN IF NOT EXISTS output JSONB;
  ALTER TABLE workflow_runs
    ADD COLUMN IF NOT EXISTS executed_by_id TEXT,
    ADD COLUMN IF NOT EXISTS executed_by_profile JSONB;

  CREATE TABLE IF NOT EXISTS workflow_run_steps (
    id UUID PRIMARY KEY,
    run_id UUID NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
    sequence INTEGER NOT NULL,
    agent TEXT NOT NULL,
    status TEXT NOT NULL
      CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
    input JSONB NOT NULL,
    output JSONB,
    error_summary TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finished_at TIMESTAMPTZ,
    UNIQUE (run_id, sequence)
  );

  ALTER TABLE workflow_run_steps
    ADD COLUMN IF NOT EXISTS node_id TEXT,
    ADD COLUMN IF NOT EXISTS node_kind TEXT,
    ADD COLUMN IF NOT EXISTS target_id TEXT;

  CREATE TABLE IF NOT EXISTS agent_settings (
    agent_id TEXT PRIMARY KEY
      CHECK (agent_id IN ('planning', 'design', 'simulation', 'implementation', 'validation')),
    settings JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ALTER TABLE agent_settings
    ADD COLUMN IF NOT EXISTS owner_id TEXT NOT NULL DEFAULT 'system',
    ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public',
    ADD COLUMN IF NOT EXISTS created_by_id TEXT,
    ADD COLUMN IF NOT EXISTS updated_by_id TEXT,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
  ALTER TABLE agent_settings DROP CONSTRAINT IF EXISTS agent_settings_pkey;
  CREATE UNIQUE INDEX IF NOT EXISTS ux_agent_settings_owner
    ON agent_settings(agent_id, owner_id);

  CREATE TABLE IF NOT EXISTS agent_common_guidance (
    id TEXT PRIMARY KEY DEFAULT 'default',
    guidance TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ALTER TABLE agent_common_guidance
    ADD COLUMN IF NOT EXISTS owner_id TEXT NOT NULL DEFAULT 'system',
    ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public',
    ADD COLUMN IF NOT EXISTS created_by_id TEXT,
    ADD COLUMN IF NOT EXISTS updated_by_id TEXT,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
  ALTER TABLE agent_common_guidance DROP CONSTRAINT IF EXISTS agent_common_guidance_pkey;
  CREATE UNIQUE INDEX IF NOT EXISTS ux_agent_common_guidance_owner
    ON agent_common_guidance(owner_id);

  CREATE TABLE IF NOT EXISTS agent_catalog (
    id TEXT PRIMARY KEY,
    stage_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    base_url TEXT NOT NULL,
    execution_path TEXT NOT NULL,
    input_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
    output_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  ALTER TABLE agent_catalog
    ADD COLUMN IF NOT EXISTS input_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS output_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS guidance TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public',
    ADD COLUMN IF NOT EXISTS created_by_id TEXT,
    ADD COLUMN IF NOT EXISTS updated_by_id TEXT;
  ALTER TABLE agent_catalog
    ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'rest'
      CHECK (kind IN ('rest', 'prompt', 'copilot-link')),
    ADD COLUMN IF NOT EXISTS model TEXT,
    ADD COLUMN IF NOT EXISTS system_prompt TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS skill_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS link_url TEXT;

  CREATE TABLE IF NOT EXISTS skill_catalog (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL CHECK (kind IN ('mapping', 'rest', 'document')),
    base_url TEXT,
    execution_path TEXT,
    http_method TEXT NOT NULL DEFAULT 'POST'
      CHECK (http_method IN ('GET', 'POST', 'PUT', 'PATCH', 'DELETE')),
    input_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
    output_schema JSONB NOT NULL DEFAULT '{}'::jsonb,
    mapping JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  ALTER TABLE skill_catalog
    ADD COLUMN IF NOT EXISTS rest_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS guidance TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public',
    ADD COLUMN IF NOT EXISTS created_by_id TEXT,
    ADD COLUMN IF NOT EXISTS updated_by_id TEXT;
  ALTER TABLE skill_catalog
    ADD COLUMN IF NOT EXISTS markdown TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb;

  CREATE TABLE IF NOT EXISTS tools (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    category TEXT,
    source_type TEXT NOT NULL CHECK (source_type IN ('url', 'file')),
    url TEXT,
    file_key UUID,
    file_name TEXT,
    file_size INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (
      (source_type = 'url' AND url IS NOT NULL AND file_key IS NULL
        AND file_name IS NULL AND file_size IS NULL)
      OR
      (source_type = 'file' AND url IS NULL AND file_key IS NOT NULL
        AND file_name IS NOT NULL AND file_size IS NOT NULL)
    )
  );
  ALTER TABLE tools
    ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public',
    ADD COLUMN IF NOT EXISTS created_by_id TEXT,
    ADD COLUMN IF NOT EXISTS updated_by_id TEXT;

  CREATE TABLE IF NOT EXISTS contents (
    id UUID PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('article', 'post', 'resource', 'video')),
    status TEXT NOT NULL DEFAULT 'draft'
      CHECK (status IN ('draft', 'published')),
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    url TEXT,
    author TEXT NOT NULL DEFAULT '',
    category TEXT,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  ALTER TABLE contents
    ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public',
    ADD COLUMN IF NOT EXISTS created_by_id TEXT,
    ADD COLUMN IF NOT EXISTS updated_by_id TEXT;

  -- 기존 DB 는 DELETE 메서드를 허용하지 않는 CHECK 가 남아 있으므로 교체한다.
  DO $$
  BEGIN
    ALTER TABLE skill_catalog DROP CONSTRAINT IF EXISTS skill_catalog_kind_check;
    ALTER TABLE skill_catalog ADD CONSTRAINT skill_catalog_kind_check
      CHECK (kind IN ('mapping', 'rest', 'document'));
    ALTER TABLE skill_catalog DROP CONSTRAINT IF EXISTS skill_catalog_http_method_check;
    ALTER TABLE skill_catalog ADD CONSTRAINT skill_catalog_http_method_check
      CHECK (http_method IN ('GET', 'POST', 'PUT', 'PATCH', 'DELETE'));
  END $$;

  CREATE INDEX IF NOT EXISTS idx_runs_workflow_started
    ON workflow_runs(workflow_id, started_at DESC);
  CREATE INDEX IF NOT EXISTS idx_run_steps_run_sequence
    ON workflow_run_steps(run_id, sequence);
  CREATE INDEX IF NOT EXISTS idx_contents_status_published
    ON contents(status, published_at DESC, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_resource
    ON audit_logs(resource_type, resource_id, created_at DESC);
`;
