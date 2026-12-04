import { clawRewards } from "@workflow/shared";

export const databaseSchema = `
  CREATE TABLE IF NOT EXISTS daily_video_feeds (
    id TEXT PRIMARY KEY,
    items JSONB NOT NULL DEFAULT '[]'::jsonb
      CHECK (jsonb_typeof(items) = 'array'),
    updated_at TIMESTAMPTZ
  );
  ALTER TABLE daily_video_feeds
    ADD COLUMN IF NOT EXISTS selection_version INTEGER NOT NULL DEFAULT 0;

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

  ALTER TABLE portal_users
    ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'user'
      CHECK (role IN ('master', 'user')),
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS session_version UUID NOT NULL DEFAULT gen_random_uuid();
  UPDATE portal_users SET role = 'master', is_active = TRUE
    WHERE (LOWER(id) = 'test' OR LOWER(mail) = 'kkh.kim@lge.com')
      AND (role <> 'master' OR NOT is_active);

  CREATE TABLE IF NOT EXISTS portal_menu_settings (
    id TEXT PRIMARY KEY,
    visible BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS portal_chat_settings (
    id TEXT PRIMARY KEY DEFAULT 'default',
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    search_catalog BOOLEAN NOT NULL DEFAULT TRUE,
    system_instructions TEXT NOT NULL DEFAULT '당신은 Robotics Lab Portal 안내 및 설계 도우미입니다. 포털에 제공된 정보와 등록 자산만 근거로 답변하고 외부 검색이나 추측을 사용하지 마세요.',
    welcome_message TEXT NOT NULL DEFAULT '안녕하세요. 현재 포털에 등록된 Workflow, Agent, Skill, Tool, Contents를 기준으로 안내해 드릴게요.',
    model_preference TEXT NOT NULL DEFAULT 'auto'
      CHECK (model_preference IN ('auto', 'claude', 'azure')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  INSERT INTO portal_chat_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;
  ALTER TABLE portal_chat_settings
    ADD COLUMN IF NOT EXISTS search_catalog BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS system_instructions TEXT NOT NULL DEFAULT '당신은 Robotics Lab Portal 안내 및 설계 도우미입니다. 포털에 제공된 정보와 등록 자산만 근거로 답변하고 외부 검색이나 추측을 사용하지 마세요.';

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
    ADD COLUMN IF NOT EXISTS http_method TEXT NOT NULL DEFAULT 'POST'
      CHECK (http_method IN ('GET', 'POST', 'PUT', 'PATCH', 'DELETE')),
    ADD COLUMN IF NOT EXISTS rest_config JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS model TEXT,
    ADD COLUMN IF NOT EXISTS options JSONB NOT NULL DEFAULT '{}'::jsonb,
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

  CREATE TABLE IF NOT EXISTS claw_ledger (
    event_key TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    activity TEXT NOT NULL CHECK (activity IN ('login', 'workflow', 'agent', 'skill', 'tool', 'post', 'comment')),
    amount INTEGER NOT NULL CHECK (amount > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_claw_user_created
    ON claw_ledger(user_id, created_at DESC, event_key);
  ALTER TABLE claw_ledger DROP CONSTRAINT IF EXISTS claw_ledger_activity_check;
  ALTER TABLE claw_ledger ADD CONSTRAINT claw_ledger_activity_check
    CHECK (activity IN ('login', 'workflow', 'agent', 'skill', 'tool', 'data', 'post', 'comment'));

  CREATE TABLE IF NOT EXISTS board_posts (
    id UUID PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    created_by_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_board_created
    ON board_posts(created_at DESC, id) WHERE deleted_at IS NULL;
  ALTER TABLE board_posts
    ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public'
      CHECK (visibility IN ('public', 'private')),
    ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';
  CREATE INDEX IF NOT EXISTS idx_board_tags ON board_posts USING GIN(tags);
  CREATE TABLE IF NOT EXISTS board_attachments (
    id UUID PRIMARY KEY,
    post_id UUID REFERENCES board_posts(id),
    created_by_id TEXT NOT NULL,
    name TEXT NOT NULL,
    media_type TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ DEFAULT NOW() + INTERVAL '24 hours'
  );
  CREATE INDEX IF NOT EXISTS idx_board_attachments_post ON board_attachments(post_id);
  CREATE INDEX IF NOT EXISTS idx_board_attachments_expiry ON board_attachments(expires_at)
    WHERE expires_at IS NOT NULL;

  CREATE TABLE IF NOT EXISTS resource_comments (
    id UUID PRIMARY KEY,
    target_type TEXT NOT NULL CHECK (target_type IN ('workflow', 'agent', 'skill', 'tool', 'post')),
    target_id TEXT NOT NULL,
    parent_id UUID REFERENCES resource_comments(id),
    body TEXT NOT NULL,
    created_by_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS idx_comments_target
    ON resource_comments(target_type, target_id, created_at, id);
  ALTER TABLE resource_comments DROP CONSTRAINT IF EXISTS resource_comments_target_type_check;
  ALTER TABLE resource_comments ADD CONSTRAINT resource_comments_target_type_check
    CHECK (target_type IN ('workflow', 'agent', 'skill', 'tool', 'data', 'post'));

  ${["workflows", "agent_catalog", "skill_catalog"].map((table) => `
    ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS claw_request_id UUID;
    CREATE UNIQUE INDEX IF NOT EXISTS ux_${table}_creation_request
      ON ${table}(created_by_id, claw_request_id);
  `).join("\n")}
  ALTER TABLE tools
    ADD COLUMN IF NOT EXISTS claw_request_id UUID,
    ADD COLUMN IF NOT EXISTS resource_kind TEXT NOT NULL DEFAULT 'tool'
      CHECK (resource_kind IN ('tool', 'data')),
    ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';
  DROP INDEX IF EXISTS ux_tools_creation_request;
  CREATE UNIQUE INDEX ux_tools_creation_request ON tools(resource_kind, created_by_id, claw_request_id);

  -- Keep creation and its reward atomic, including existing resource creation paths.
  CREATE OR REPLACE FUNCTION award_creation_claw() RETURNS TRIGGER AS $$
  DECLARE
    claw_activity TEXT := TG_ARGV[0];
  BEGIN
    IF TG_ARGV[0] = 'tool' AND to_jsonb(NEW)->>'resource_kind' = 'data' THEN
      claw_activity := 'data';
    END IF;
    IF NEW.created_by_id IS NOT NULL THEN
      INSERT INTO claw_ledger(event_key, user_id, activity, amount)
      VALUES (
        claw_activity || ':' || NEW.created_by_id || ':' ||
          COALESCE(to_jsonb(NEW)->>'claw_request_id', NEW.id::text),
        NEW.created_by_id, claw_activity,
        CASE WHEN claw_activity='data' THEN ${clawRewards.data} ELSE TG_ARGV[1]::integer END
      )
      ON CONFLICT (event_key) DO NOTHING;
    END IF;
    RETURN NEW;
  END;
  $$ LANGUAGE plpgsql;
  ${([
    ["workflows", "workflow"], ["agent_catalog", "agent"], ["skill_catalog", "skill"],
    ["tools", "tool"], ["board_posts", "post"], ["resource_comments", "comment"],
  ] as const).map(([table, activity]) => `
    DROP TRIGGER IF EXISTS claw_on_create ON ${table};
    CREATE TRIGGER claw_on_create AFTER INSERT ON ${table}
      FOR EACH ROW EXECUTE FUNCTION award_creation_claw('${activity}', '${clawRewards[activity]}');
  `).join("\n")}
`;
