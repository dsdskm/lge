import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "node:crypto";
import {
  defaultAgentSettings,
  emptyWorkflowDefinition,
  knowledgeAgents,
  legacyWorkflowDefinition,
  workflowStages,
  workflowAgents,
  applyWorkflowTransform,
  type WorkflowTransformRule,
} from "@workflow/shared";
import type {
  AgentAvailability,
  AgentInput,
  AgentSettingsMap,
  DashboardData,
  KnowledgeAgentId,
  SkillRestConfig,
  WorkflowRunInput,
  PrototypeRunOutput,
  WorkflowDefinition,
  WorkflowAgentId,
  WorkflowNode,
  Workflow,
  WorkflowRun,
  WorkflowRunStep,
  Skill,
  SkillInput,
  AuthUser,
  ResourceVisibility,
} from "@workflow/shared";
import { DatabaseService } from "../../database/database.service.js";
import {
  DEFAULT_REST_CONFIG,
  EXECUTION_PATH_PATTERN,
  SKILL_HTTP_METHODS,
  normalizeGuidance,
  normalizeRestConfig,
  readRestConfig,
} from "../skills/skill-rest-config.js";
import type { CreateWorkflowDto } from "../workflows/create-workflow.dto.js";
import type { UpdateWorkflowDefinitionDto } from "../workflows/workflow-definition.dto.js";
import { AccountService } from "../../auth/account.service.js";
import { PassThrough } from "node:stream";
import { basename } from "node:path";
import { ZipArchive } from "archiver";
import { LlmRunService } from "../../llm/llm-run.service.js";
import { invokeRestSkill } from "../../llm/skill-tools.js";
import type { TestRestAgentDto } from "../agents/test-rest-agent.dto.js";
import {
  callRestAgent,
  DEFAULT_AGENT_REST_CONFIG,
} from "../agents/agent-rest.client.js";

type WorkflowRow = {
  id: string;
  name: string;
  description: string;
  status: Workflow["status"];
  version: number;
  definition: unknown;
  createdAt: Date | string;
  updatedAt: Date | string;
  visibility: ResourceVisibility;
  createdById: string | null;
  updatedById: string | null;
};

type RunRow = {
  id: string;
  workflowId: string;
  workflowName: string;
  workflowVersion: number;
  status: WorkflowRun["status"];
  startedAt: Date | string;
  finishedAt: Date | string | null;
  errorSummary: string | null;
  input: WorkflowRunInput;
  output: PrototypeRunOutput | null;
  executedById: string | null;
};

type RunStepRow = {
  id: string;
  sequence: number;
  agent: string;
  status: WorkflowRunStep["status"];
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  errorSummary: string | null;
  startedAt: Date | string;
  finishedAt: Date | string | null;
};

type RunStepWithRunIdRow = RunStepRow & { runId: string };
type AgentSettingsRow = { agentId: string; settings: unknown };
type AgentCatalogRow = Omit<AgentInput, "restConfig"> & {
  restConfig?: SkillRestConfig;
  id: string;
  isBuiltin: boolean;
  guidance: string;
  visibility: ResourceVisibility;
  createdById: string | null;
  updatedById: string | null;
};
type AgentCatalogDbRow = AgentCatalogRow;

type SkillDbRow = Omit<Skill, "restConfig"> & { restConfig: unknown };

const SKILL_COLUMNS = `id, name, description, guidance, kind,
  base_url AS "baseUrl", execution_path AS "executionPath",
  http_method AS "httpMethod", rest_config AS "restConfig",
  input_schema AS "inputSchema", output_schema AS "outputSchema",
  mapping, is_active AS "isActive", visibility,
  created_by_id AS "createdById", updated_by_id AS "updatedById",
  markdown, attachments`;

const BUILTIN_AGENT_URL_ENV: Record<string, string> = {
  planning: "PLANNING_AGENT_URL",
  design: "DESIGN_AGENT_URL",
  simulation: "SIMULATION_AGENT_URL",
  implementation: "IMPLEMENTATION_AGENT_URL",
  validation: "VALIDATION_AGENT_URL",
};

function toSkill(row: SkillDbRow): Skill {
  return {
    ...row,
    guidance: row.guidance ?? "",
    restConfig: readRestConfig(row.restConfig),
    mapping: row.mapping ?? [],
    visibility: row.visibility,
    createdById: row.createdById,
    updatedById: row.updatedById,
    markdown: row.markdown ?? "",
    attachments: row.attachments ?? [],
  };
}
function toIsoString(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapWorkflow(row: WorkflowRow): Workflow {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: row.status,
    version: row.version,
    definition: normalizeWorkflowDefinition(row.definition),
    createdAt: toIsoString(row.createdAt)!,
    updatedAt: toIsoString(row.updatedAt)!,
    visibility: row.visibility,
    createdById: row.createdById,
    updatedById: row.updatedById,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertSettingsKeys(
  value: Record<string, unknown>,
  allowed: string[],
): void {
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new BadRequestException("Agent settings contain unsupported fields.");
  }
}

function boundedSetting(
  value: unknown,
  field: string,
  minimum: number,
  maximum: number,
): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < minimum ||
    value > maximum
  ) {
    throw new BadRequestException(
      `${field} must be a number between ${minimum} and ${maximum}.`,
    );
  }
  return value;
}

function normalizeAgentSettings(
  agentId: "planning",
  value: unknown,
): AgentSettingsMap["planning"];
function normalizeAgentSettings(
  agentId: "design",
  value: unknown,
): AgentSettingsMap["design"];
function normalizeAgentSettings(
  agentId: "simulation",
  value: unknown,
): AgentSettingsMap["simulation"];
function normalizeAgentSettings(
  agentId: "implementation",
  value: unknown,
): AgentSettingsMap["implementation"];
function normalizeAgentSettings(
  agentId: "validation",
  value: unknown,
): AgentSettingsMap["validation"];
function normalizeAgentSettings(
  agentId: WorkflowAgentId,
  value: unknown,
): AgentSettingsMap[WorkflowAgentId] {
  if (!isRecord(value)) {
    throw new BadRequestException("Agent settings must be an object.");
  }

  switch (agentId) {
    case "planning":
      assertSettingsKeys(value, ["outputLanguage", "detailLevel"]);
      if (
        (value.outputLanguage !== "ko" && value.outputLanguage !== "en") ||
        (value.detailLevel !== "concise" && value.detailLevel !== "detailed")
      ) {
        throw new BadRequestException("Planning Agent settings are invalid.");
      }
      return {
        outputLanguage: value.outputLanguage,
        detailLevel: value.detailLevel,
      };
    case "design":
      assertSettingsKeys(value, ["engine"]);
      if (value.engine !== "claude-cli" && value.engine !== "template") {
        throw new BadRequestException("Design Agent engine is invalid.");
      }
      return { engine: value.engine };
    case "simulation":
      assertSettingsKeys(value, [
        "durationSec",
        "linearVelocity",
        "angularVelocity",
        "timeStep",
      ]);
      return {
        durationSec: boundedSetting(value.durationSec, "durationSec", 0.1, 60),
        linearVelocity: boundedSetting(
          value.linearVelocity,
          "linearVelocity",
          -1,
          1,
        ),
        angularVelocity: boundedSetting(
          value.angularVelocity,
          "angularVelocity",
          -3.14,
          3.14,
        ),
        timeStep: boundedSetting(value.timeStep, "timeStep", 0.02, 0.5),
      };
    case "implementation":
      assertSettingsKeys(value, ["packageSuffix", "rosDistro"]);
      if (
        typeof value.packageSuffix !== "string" ||
        !/^[a-z][a-z0-9_]{0,20}$/.test(value.packageSuffix) ||
        typeof value.rosDistro !== "string" ||
        !/^[a-z][a-z0-9_-]{0,30}$/.test(value.rosDistro)
      ) {
        throw new BadRequestException("Implementation Agent settings are invalid.");
      }
      return {
        packageSuffix: value.packageSuffix,
        rosDistro: value.rosDistro,
      };
    case "validation":
      assertSettingsKeys(value, ["strictness"]);
      if (value.strictness !== "standard" && value.strictness !== "strict") {
        throw new BadRequestException("Validation Agent strictness is invalid.");
      }
      return { strictness: value.strictness };
  }
}

function normalizeWorkflowDefinition(value: unknown): WorkflowDefinition {
  if (!isRecord(value) || !Array.isArray(value.stages) || value.stages.length === 0) {
    return structuredClone(emptyWorkflowDefinition);
  }

  const seen = new Set<string>();
  const seenStageIds = new Set<string>();
  const stages = value.stages.map((stage): WorkflowDefinition["stages"][number] => {
    if (
      !isRecord(stage) ||
      typeof stage.id !== "string" ||
      !/^[a-z0-9][a-z0-9-]{0,80}$/.test(stage.id) ||
      seenStageIds.has(stage.id) ||
      !Array.isArray(stage.nodes)
    ) {
      throw new BadRequestException("Stored workflow stage IDs must be unique and valid.");
    }
    seenStageIds.add(stage.id);
    const nodes = stage.nodes.map((node): WorkflowNode => {
      if (!isRecord(node) || typeof node.id !== "string" || seen.has(node.id)) {
        throw new Error("Stored workflow node IDs must be unique strings.");
      }
      seen.add(node.id);
      if (node.kind === "agent") {
        if (typeof node.agent !== "string" || !/^[a-z0-9][a-z0-9-]{0,80}$/.test(node.agent)) {
          throw new Error(`Workflow Agent node ${node.id} has an invalid Agent ID.`);
        }
        const customGuidance =
          typeof node.customGuidance === "string"
            ? node.customGuidance.trim().slice(0, 4000)
            : "";
        return {
          id: node.id,
          kind: "agent",
          agent: node.agent,
          inputMappings:
            node.inputMappings === undefined
              ? []
              : normalizeMappings(node.inputMappings, "input mapping"),
          customGuidance,
        };
      }
      if (
        node.kind === "skill" &&
        typeof node.skill === "string"
      ) {
        return {
          id: node.id,
          kind: "skill",
          skill: node.skill,
          inputMappings: node.inputMappings === undefined
            ? []
            : normalizeMappings(node.inputMappings, "input mapping"),
        };
      }
      if (node.kind === "transform") {
        const mode = node.mode === "llm" ? "llm" : "mapping";
        const rules = Array.isArray(node.rules)
          ? node.rules.map((rule) => {
              if (!isRecord(rule)) throw new Error(`Workflow transform rule in ${node.id} is invalid.`);
              const normalized = normalizeMappings([rule], "transform rule")[0]!;
              return {
                ...normalized,
                operation: typeof rule.operation === "string" ? rule.operation : "copy",
                argument: typeof rule.argument === "string" ? rule.argument.slice(0, 2000) : undefined,
                fallback: rule.fallback,
                required: rule.required === true,
              } as WorkflowTransformRule;
            })
          : [];
        return {
          id: node.id,
          kind: "transform",
          mode,
          rules,
          inputMappings: node.inputMappings === undefined
            ? []
            : normalizeMappings(node.inputMappings, "transform input mapping"),
          model: typeof node.model === "string" ? node.model : undefined,
          instructions: typeof node.instructions === "string"
            ? node.instructions.trim().slice(0, 8000)
            : "",
        };
      }
      throw new Error(`Workflow node ${node.id} is invalid.`);
    });
    return {
      id: stage.id,
      name: typeof stage.name === "string" ? stage.name : undefined,
      nodes,
      knowledgeAgentIds: normalizeKnowledgeAgentIds(stage.knowledgeAgentIds),
    };
  });
  const availableNodeIds = new Set<string>();
  for (const stage of stages) {
    for (const node of stage.nodes) {
      for (const mapping of node.inputMappings ?? []) {
        const [root, nodeId] = mapping.source.split(".");
        if (root === "steps" && nodeId && !availableNodeIds.has(nodeId)) {
          throw new BadRequestException(`입력 매핑은 이전 노드만 참조할 수 있습니다: ${mapping.source}`);
        }
      }
      availableNodeIds.add(node.id);
      if (node.kind === "agent" && workflowAgents.some((agent) => agent.id === node.agent)) {
        availableNodeIds.add(`${node.agent}-agent`);
      } else if (node.kind === "skill") {
        availableNodeIds.add(node.skill);
      } else {
        availableNodeIds.add(node.id);
      }
    }
  }
  return { stages };
}

function normalizeKnowledgeAgentIds(value: unknown): KnowledgeAgentId[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    throw new BadRequestException("Stage knowledgeAgentIds must be an array.");
  }
  const selected: KnowledgeAgentId[] = [];
  for (const id of value) {
    const agent = knowledgeAgents.find((candidate) => candidate.id === id);
    if (!agent) {
      throw new BadRequestException(`Unknown Knowledge Agent: ${String(id)}.`);
    }
    if (selected.includes(agent.id)) {
      throw new BadRequestException(`Knowledge Agent ${agent.id} is selected more than once.`);
    }
    selected.push(agent.id);
  }
  return selected;
}

function normalizeAgentInput(value: AgentInput): AgentInput {
  const kind = value.kind ?? "rest";
  if (
    typeof value.stageId !== "string" ||
    !/^[a-z0-9][a-z0-9-]{0,80}$/.test(value.stageId)
  ) {
    throw new BadRequestException("Agent stage ID is invalid.");
  }
  const name = value.name.trim();
  const description = value.description.trim();
  const guidance = (value.guidance ?? "").trim();
  if (!name || name.length > 80 || description.length > 500) {
    throw new BadRequestException("Agent name or description is invalid.");
  }
  if (guidance.length > 4000) {
    throw new BadRequestException("Agent guidance must be 4000 characters or fewer.");
  }
  let baseUrl: string | undefined;
  let executionPath: string | undefined;
  if (kind === "rest") {
    let url: URL;
    try {
      url = new URL(value.baseUrl ?? "");
    } catch {
      throw new BadRequestException("Agent base URL is invalid.");
    }
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    ) {
      throw new BadRequestException("Agent base URL must contain only an HTTP(S) origin.");
    }
    if (!value.executionPath || !EXECUTION_PATH_PATTERN.test(value.executionPath)) {
      throw new BadRequestException("Agent execution path is invalid.");
    }
    baseUrl = url.origin;
    executionPath = value.executionPath;
  }
  if (kind === "prompt" && !value.systemPrompt?.trim()) {
    throw new BadRequestException("Prompt Agent requires system instructions.");
  }
  if (kind === "copilot-link") {
    try {
      const link = new URL(value.linkUrl ?? "");
      if (link.protocol !== "https:") throw new Error();
    } catch {
      throw new BadRequestException("Copilot Agent link must be an HTTPS URL.");
    }
  }
  return {
    kind,
    stageId: value.stageId,
    name,
    description,
    guidance,
    baseUrl,
    executionPath,
    httpMethod: value.httpMethod ?? "POST",
    restConfig: normalizeRestConfig({
      ...DEFAULT_AGENT_REST_CONFIG,
      ...(value.restConfig ?? {}),
    }),
    inputSchema: value.inputSchema ?? {},
    outputSchema: value.outputSchema ?? {},
    model: value.model,
    options: value.options ?? {},
    systemPrompt: value.systemPrompt?.trim() ?? "",
    skillIds: value.skillIds ?? [],
    attachments: value.attachments ?? [],
    linkUrl: value.linkUrl,
  };
}

function normalizeMappings(value: unknown, label: string) {
  if (!Array.isArray(value)) {
    throw new BadRequestException(`Workflow ${label}s must be an array.`);
  }
  return value.map((mapping) => {
    if (
      !isRecord(mapping) ||
      typeof mapping.target !== "string" ||
      typeof mapping.source !== "string" ||
      !mapping.target.trim() ||
      !mapping.source.trim()
    ) {
      throw new BadRequestException(`Workflow ${label} is invalid.`);
    }
    const target = mapping.target.trim();
    const source = mapping.source.trim();
    const targetParts = target.split(".");
    const sourceParts = source.split(".");
    if (
      targetParts.some((part) => !part || isUnsafePathPart(part)) ||
      sourceParts.some((part) => !part || isUnsafePathPart(part)) ||
      (sourceParts[0] !== "input" && sourceParts[0] !== "steps")
    ) {
      throw new BadRequestException(`Workflow ${label} contains an invalid data path.`);
    }
    return { target, source };
  });
}

function isUnsafePathPart(part: string) {
  return part === "__proto__" || part === "prototype" || part === "constructor";
}

function getPath(source: string, input: WorkflowRunInput, steps: Record<string, Record<string, unknown>>) {
  const parts = source.split(".");
  if (parts.some((part) => !part || isUnsafePathPart(part))) {
    throw new Error(`Invalid data path: ${source}`);
  }
  let value: unknown;
  if (parts[0] === "input") {
    value = input;
    parts.shift();
  } else if (parts[0] === "steps") {
    value = steps;
    parts.shift();
  } else {
    throw new Error(`Data path must start with input or steps: ${source}`);
  }
  for (const part of parts) {
    if (!isRecord(value) || !(part in value)) {
      throw new Error(`Data path not found: ${source}`);
    }
    value = value[part];
  }
  return value;
}

function setPath(target: Record<string, unknown>, path: string, value: unknown) {
  const parts = path.split(".");
  if (parts.some((part) => !part || isUnsafePathPart(part))) {
    throw new Error(`Invalid Agent input path: ${path}`);
  }
  let current = target;
  for (const part of parts.slice(0, -1)) {
    const next = current[part];
    if (next !== undefined && !isRecord(next)) {
      throw new Error(`Agent input path conflicts with an existing value: ${path}`);
    }
    if (next === undefined) current[part] = {};
    current = current[part] as Record<string, unknown>;
  }
  current[parts.at(-1)!] = value;
}

function mapRun(row: RunRow): WorkflowRun {
  return {
    id: row.id,
    workflowId: row.workflowId,
    workflowName: row.workflowName,
    workflowVersion: row.workflowVersion,
    status: row.status,
    startedAt: toIsoString(row.startedAt)!,
    finishedAt: toIsoString(row.finishedAt),
    errorSummary: row.errorSummary,
    input: row.input,
    output: row.output,
    executedById: row.executedById,
  };
}

function mapRunStep(row: RunStepRow): WorkflowRunStep {
  return {
    id: row.id,
    sequence: row.sequence,
    agent: row.agent,
    status: row.status,
    input: row.input,
    output: row.output,
    errorSummary: row.errorSummary,
    startedAt: toIsoString(row.startedAt)!,
    finishedAt: toIsoString(row.finishedAt),
  };
}

@Injectable()
export class PortalService {
  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
    private readonly accounts: AccountService,
    private readonly llm: LlmRunService,
  ) {}

  async health(): Promise<{ status: "ok" }> {
    await this.database.query("SELECT 1");
    return { status: "ok" };
  }

  async testRestAgent(value: TestRestAgentDto): Promise<Record<string, unknown>> {
    const agent = normalizeAgentInput({
      stageId: "rest-test",
      name: "REST test",
      description: "",
      kind: "rest",
      baseUrl: value.baseUrl,
      executionPath: value.executionPath,
      httpMethod: value.httpMethod,
      restConfig: {
        ...DEFAULT_AGENT_REST_CONFIG,
        ...(value.restConfig ?? {}),
      },
    });
    return callRestAgent(agent, value.input);
  }

  async listAgents(actor: AuthUser): Promise<AgentAvailability[]> {
    const agents = await this.getAgentCatalog(actor);
    return Promise.all(agents.map((agent) => this.checkAgentAvailability(agent)));
  }

  async getPromptAgent(id: string, actor: AuthUser): Promise<AgentAvailability> {
    const agent = await this.getActiveAgent(id);
    if (!this.accounts.canRead(actor, agent)) {
      throw new NotFoundException("Agent not found.");
    }
    if (agent.kind !== "prompt") {
      throw new BadRequestException("Only Prompt Agents can be executed in the portal.");
    }
    return this.checkAgentAvailability(agent);
  }

  async createAgent(
    value: Omit<AgentInput, "stageId"> & { stageId?: string },
    actor: AuthUser,
    requestId?: string,
  ): Promise<AgentAvailability> {
    const id = `custom-${randomUUID()}`;
    const agent = normalizeAgentInput({ ...value, stageId: value.stageId ?? id });
    if (agent.kind === "prompt" && agent.skillIds?.length) {
      this.assertAgentSkills(agent, await this.listSkills(actor), value.visibility ?? "private");
    }
    const result = await this.database.query<AgentCatalogDbRow>(
      `INSERT INTO agent_catalog
        (id, stage_id, name, description, guidance, base_url, execution_path, input_schema, output_schema,
         kind, http_method, rest_config, model, options, system_prompt, skill_ids, attachments, link_url,
         visibility, created_by_id, updated_by_id, claw_request_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb,
         $10, $11, $12::jsonb, $13, $14::jsonb, $15, $16::jsonb, $17::jsonb, $18, $19, $20, $20, $21)
       ON CONFLICT (created_by_id, claw_request_id) DO UPDATE
         SET claw_request_id = EXCLUDED.claw_request_id
       RETURNING id, stage_id AS "stageId", name, description, guidance,
                 base_url AS "baseUrl", execution_path AS "executionPath",
                 input_schema AS "inputSchema", output_schema AS "outputSchema",
                 is_builtin AS "isBuiltin", visibility, created_by_id AS "createdById",
                 updated_by_id AS "updatedById", kind, http_method AS "httpMethod",
                 rest_config AS "restConfig", model, options, system_prompt AS "systemPrompt",
                 skill_ids AS "skillIds", attachments, link_url AS "linkUrl"`,
      [id, agent.stageId, agent.name, agent.description, agent.guidance ?? "",
       agent.baseUrl ?? "", agent.executionPath ?? "", JSON.stringify(agent.inputSchema ?? {}),
       JSON.stringify(agent.outputSchema ?? {}), agent.kind, agent.httpMethod ?? "POST",
       JSON.stringify(agent.restConfig ?? DEFAULT_AGENT_REST_CONFIG), agent.model ?? null,
       JSON.stringify(agent.options ?? {}), agent.systemPrompt ?? "", JSON.stringify(agent.skillIds ?? []),
       JSON.stringify(agent.attachments ?? []), agent.linkUrl ?? null,
       value.visibility ?? "private", actor.id, requestId ?? null],
    );
    const created = await this.checkAgentAvailability(result.rows[0]!);
    if (created.id === id) await this.accounts.audit(actor, "agent", created.id, "create", created);
    return created;
  }

  async updateAgent(id: string, value: Partial<AgentInput>, actor: AuthUser): Promise<AgentAvailability> {
    const current = await this.getActiveAgent(id);
    this.accounts.assertOwner(actor, current, "Agent");
    const agent = normalizeAgentInput({
      stageId: value.stageId ?? current.stageId,
      name: value.name ?? current.name,
      description: value.description ?? current.description,
      guidance: value.guidance ?? current.guidance,
      baseUrl: value.baseUrl ?? current.baseUrl,
      executionPath: value.executionPath ?? current.executionPath,
      httpMethod: value.httpMethod ?? current.httpMethod,
      restConfig: value.restConfig ?? current.restConfig,
      inputSchema: value.inputSchema ?? current.inputSchema,
      outputSchema: value.outputSchema ?? current.outputSchema,
      kind: value.kind ?? current.kind,
      model: value.model ?? current.model,
      options: value.options ?? current.options,
      systemPrompt: value.systemPrompt ?? current.systemPrompt,
      skillIds: value.skillIds ?? current.skillIds,
      attachments: value.attachments ?? current.attachments,
      linkUrl: value.linkUrl ?? current.linkUrl ?? undefined,
    });
    if (agent.stageId !== current.stageId) {
      await this.assertAgentNotUsedOutsideStage(id, agent.stageId);
    }
    if (agent.kind === "prompt" && agent.skillIds?.length) {
      this.assertAgentSkills(agent, await this.listSkills(actor), value.visibility ?? current.visibility);
    }
    if (current.visibility === "public" && value.visibility === "private") {
      await this.assertResourceNotInUse("agent", id, true);
    }
    const result = await this.database.query<AgentCatalogDbRow>(
      `UPDATE agent_catalog
       SET stage_id = $2, name = $3, description = $4, guidance = $5, base_url = $6,
           execution_path = $7, input_schema=$8::jsonb, output_schema=$9::jsonb,
           kind = $10, http_method = $11, rest_config = $12::jsonb, model = $13,
           options = $14::jsonb, system_prompt = $15, skill_ids = $16::jsonb,
           attachments = $17::jsonb, link_url = $18, visibility = $19, updated_by_id = $20,
           updated_at = NOW()
       WHERE id = $1 AND is_active = TRUE
       RETURNING id, stage_id AS "stageId", name, description, guidance,
                 base_url AS "baseUrl", execution_path AS "executionPath",
                 input_schema AS "inputSchema", output_schema AS "outputSchema",
                 is_builtin AS "isBuiltin", visibility, created_by_id AS "createdById",
                 updated_by_id AS "updatedById", kind, http_method AS "httpMethod",
                 rest_config AS "restConfig", model, options, system_prompt AS "systemPrompt",
                 skill_ids AS "skillIds", attachments, link_url AS "linkUrl"`,
      [id, agent.stageId, agent.name, agent.description, agent.guidance ?? "",
       agent.baseUrl ?? "", agent.executionPath ?? "", JSON.stringify(agent.inputSchema ?? {}),
       JSON.stringify(agent.outputSchema ?? {}), agent.kind, agent.httpMethod ?? "POST",
       JSON.stringify(agent.restConfig ?? DEFAULT_AGENT_REST_CONFIG), agent.model ?? null,
       JSON.stringify(agent.options ?? {}), agent.systemPrompt ?? "", JSON.stringify(agent.skillIds ?? []),
       JSON.stringify(agent.attachments ?? []), agent.linkUrl ?? null,
       value.visibility ?? current.visibility, actor.id],
    );
    if (result.rowCount === 0) throw new NotFoundException("Agent not found.");
    const updated = await this.checkAgentAvailability(result.rows[0]!);
    await this.accounts.audit(actor, "agent", id, "update", updated);
    return updated;
  }

  async deleteAgent(id: string, actor: AuthUser): Promise<{ deleted: true }> {
    const current = await this.getActiveAgent(id);
    this.accounts.assertOwner(actor, current, "Agent");
    await this.assertResourceNotInUse("agent", id);
    const result = await this.database.query(
      `UPDATE agent_catalog
       SET is_active = FALSE, updated_at = NOW()
       WHERE id = $1 AND is_active = TRUE`,
      [id],
    );
    if (result.rowCount === 0) throw new NotFoundException("Agent not found.");
    await this.accounts.audit(actor, "agent", id, "delete", current);
    return { deleted: true };
  }

  async listSkills(actor: AuthUser): Promise<Skill[]> {
    const result = await this.database.query<SkillDbRow>(`
      SELECT ${SKILL_COLUMNS}
      FROM skill_catalog
      WHERE is_active = TRUE
        AND (visibility = 'public' OR created_by_id = $1)
      ORDER BY created_at, id
    `, [actor.id]);
    return result.rows.map(toSkill);
  }

  async createSkill(value: SkillInput, actor: AuthUser, requestId?: string): Promise<Skill> {
    const skill = this.normalizeSkill(value);
    const id = `skill-${randomUUID()}`;
    const result = await this.database.query<SkillDbRow>(`
      INSERT INTO skill_catalog
        (id, name, description, guidance, kind, base_url, execution_path, http_method,
         rest_config, input_schema, output_schema, mapping, visibility, created_by_id, updated_by_id,
         markdown, attachments, claw_request_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,$12::jsonb,$13,$14,$14,$15,$16::jsonb,$17)
      ON CONFLICT (created_by_id, claw_request_id) DO UPDATE
        SET claw_request_id = EXCLUDED.claw_request_id
      RETURNING ${SKILL_COLUMNS}
    `, [
      id, skill.name, skill.description, skill.guidance, skill.kind, skill.baseUrl,
      skill.executionPath, skill.httpMethod, JSON.stringify(skill.restConfig),
      JSON.stringify(skill.inputSchema), JSON.stringify(skill.outputSchema),
      JSON.stringify(skill.mapping),
      value.visibility ?? "private",
      actor.id,
      skill.markdown ?? "",
      JSON.stringify(skill.attachments ?? []),
      requestId ?? null,
    ]);
    const created = toSkill(result.rows[0]!);
    if (created.id === id) await this.accounts.audit(actor, "skill", id, "create", created);
    return created;
  }

  async updateSkill(id: string, value: Partial<SkillInput>, actor: AuthUser): Promise<Skill> {
    const current = await this.getActiveSkill(id);
    this.accounts.assertOwner(actor, current, "Skill");
    if (current.visibility === "public" && value.visibility === "private") {
      await this.assertResourceNotInUse("skill", id, true);
    }
    if (value.kind !== undefined && value.kind !== current.kind) {
      await this.assertResourceNotInUse("skill", id);
    }
    const skill = this.normalizeSkill({
      name: value.name ?? current.name,
      description: value.description ?? current.description,
      guidance: value.guidance ?? current.guidance,
      kind: value.kind ?? current.kind,
      baseUrl: value.baseUrl ?? current.baseUrl ?? undefined,
      executionPath: value.executionPath ?? current.executionPath ?? undefined,
      httpMethod: value.httpMethod ?? current.httpMethod,
      restConfig: { ...current.restConfig, ...(value.restConfig ?? {}) },
      inputSchema: value.inputSchema ?? current.inputSchema,
      outputSchema: value.outputSchema ?? current.outputSchema,
      mapping: value.mapping ?? current.mapping,
      markdown: value.markdown ?? current.markdown,
      attachments: value.attachments ?? current.attachments,
    });
    const result = await this.database.query<SkillDbRow>(`
      UPDATE skill_catalog
      SET name=$2, description=$3, guidance=$4, kind=$5, base_url=$6, execution_path=$7,
          http_method=$8, rest_config=$9::jsonb, input_schema=$10::jsonb,
          output_schema=$11::jsonb, mapping=$12::jsonb, visibility=$13,
          updated_by_id=$14, markdown=$15, attachments=$16::jsonb, updated_at=NOW()
      WHERE id=$1 AND is_active=TRUE
      RETURNING ${SKILL_COLUMNS}
    `, [
      id, skill.name, skill.description, skill.guidance, skill.kind, skill.baseUrl,
      skill.executionPath, skill.httpMethod, JSON.stringify(skill.restConfig),
      JSON.stringify(skill.inputSchema), JSON.stringify(skill.outputSchema),
      JSON.stringify(skill.mapping),
      value.visibility ?? current.visibility,
      actor.id,
      skill.markdown ?? "",
      JSON.stringify(skill.attachments ?? []),
    ]);
    if (result.rowCount === 0) throw new NotFoundException("Skill not found.");
    const updated = toSkill(result.rows[0]!);
    await this.accounts.audit(actor, "skill", id, "update", updated);
    return updated;
  }

  async deleteSkill(id: string, actor: AuthUser): Promise<{ deleted: true }> {
    const current = await this.getActiveSkill(id);
    this.accounts.assertOwner(actor, current, "Skill");
    await this.assertResourceNotInUse("skill", id);
    const result = await this.database.query(
      "UPDATE skill_catalog SET is_active=FALSE, updated_at=NOW() WHERE id=$1 AND is_active=TRUE",
      [id],
    );
    if (result.rowCount === 0) throw new NotFoundException("Skill not found.");
    await this.accounts.audit(actor, "skill", id, "delete", current);
    return { deleted: true };
  }

  private async getAgentCatalog(actor?: AuthUser): Promise<AgentCatalogRow[]> {
    const result = await this.database.query<AgentCatalogDbRow>(
      `SELECT id, stage_id AS "stageId", name, description, guidance,
              base_url AS "baseUrl", execution_path AS "executionPath",
              input_schema AS "inputSchema", output_schema AS "outputSchema",
              is_builtin AS "isBuiltin", visibility,
              created_by_id AS "createdById", updated_by_id AS "updatedById",
              kind, http_method AS "httpMethod", rest_config AS "restConfig",
              model, options, system_prompt AS "systemPrompt", skill_ids AS "skillIds",
              attachments, link_url AS "linkUrl"
       FROM agent_catalog
       WHERE is_active = TRUE
         AND ($1::text IS NULL OR visibility = 'public' OR created_by_id = $1)
       ORDER BY created_at, id`,
      [actor?.id ?? null],
    );
    return result.rows.map((agent) => {
      const envKey = agent.isBuiltin ? BUILTIN_AGENT_URL_ENV[agent.id] : undefined;
      const baseUrl = envKey ? this.config.get<string>(envKey) : undefined;
      return baseUrl ? { ...agent, baseUrl } : agent;
    });
  }

  private async getActiveAgent(id: string): Promise<AgentCatalogRow> {
    const result = await this.database.query<AgentCatalogDbRow>(
      `SELECT id, stage_id AS "stageId", name, description, guidance,
              base_url AS "baseUrl", execution_path AS "executionPath",
              input_schema AS "inputSchema", output_schema AS "outputSchema",
              is_builtin AS "isBuiltin", visibility,
              created_by_id AS "createdById", updated_by_id AS "updatedById",
              kind, http_method AS "httpMethod", rest_config AS "restConfig",
              model, options, system_prompt AS "systemPrompt", skill_ids AS "skillIds",
              attachments, link_url AS "linkUrl"
       FROM agent_catalog
       WHERE id = $1 AND is_active = TRUE`,
      [id],
    );
    if (result.rowCount === 0) throw new NotFoundException("Agent not found.");
    return result.rows[0]!;
  }

  private async getActiveSkill(id: string): Promise<Skill> {
    const result = await this.database.query<SkillDbRow>(`
      SELECT ${SKILL_COLUMNS}
      FROM skill_catalog
      WHERE id=$1 AND is_active=TRUE
    `, [id]);
    if (result.rowCount === 0) throw new NotFoundException("Skill not found.");
    return toSkill(result.rows[0]!);
  }

  private normalizeSkill(value: SkillInput): Skill {
    const name = value.name?.trim() ?? "";
    if (!name || name.length > 80) {
      throw new BadRequestException("Skill name is invalid.");
    }
    if (value.kind !== "mapping" && value.kind !== "rest" && value.kind !== "document") {
      throw new BadRequestException("Skill kind is invalid.");
    }
    let baseUrl: string | null = null;
    let executionPath: string | null = null;
    let restConfig: SkillRestConfig = { ...DEFAULT_REST_CONFIG, headers: {}, queryParams: {} };
    const httpMethod = value.httpMethod ?? "POST";
    if (value.kind === "rest") {
      if (!value.baseUrl || !value.executionPath) {
        throw new BadRequestException("REST Skill requires a base URL and execution path.");
      }
      try {
        const url = new URL(value.baseUrl);
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
          throw new Error();
        }
        baseUrl = url.origin;
      } catch {
        throw new BadRequestException("REST Skill base URL is invalid.");
      }
      if (!EXECUTION_PATH_PATTERN.test(value.executionPath)) {
        throw new BadRequestException("REST Skill execution path is invalid.");
      }
      executionPath = value.executionPath;
      if (!SKILL_HTTP_METHODS.includes(httpMethod)) {
        throw new BadRequestException("REST Skill HTTP method is invalid.");
      }
      restConfig = normalizeRestConfig(value.restConfig);
    }
    if (value.kind === "document" && !value.markdown?.trim()) {
      throw new BadRequestException("Document Skill requires SKILL.md content.");
    }
    return {
      id: "",
      name,
      description: value.description?.trim() ?? "",
      guidance: normalizeGuidance(value.guidance),
      kind: value.kind,
      baseUrl,
      executionPath,
      httpMethod,
      restConfig,
      inputSchema: value.inputSchema ?? {},
      outputSchema: value.outputSchema ?? {},
      mapping: (value.mapping ?? []).filter((item) =>
        typeof item.target === "string" &&
        item.target.trim() &&
        typeof item.source === "string" &&
        item.source.trim()
      ),
      isActive: true,
      visibility: value.visibility ?? "private",
      createdById: null,
      updatedById: null,
      markdown: value.markdown?.trim() ?? "",
      attachments: value.attachments ?? [],
    };
  }

  async downloadSkillPackage(id: string, actor: AuthUser): Promise<{
    name: string;
    stream: PassThrough;
  }> {
    const skill = await this.getActiveSkill(id);
    if (!this.accounts.canRead(actor, skill)) {
      throw new NotFoundException("Skill not found.");
    }
    const stream = new PassThrough();
    const archive = new ZipArchive({ zlib: { level: 9 } });
    archive.on("error", (error: Error) => stream.destroy(error));
    archive.pipe(stream);
    const folder =
      basename(skill.name).replace(/[^A-Za-z0-9._-]+/g, "-") || "skill";
    const markdown =
      skill.markdown?.trim() ||
      `# ${skill.name}\n\n${skill.description || "No description."}\n\n## Guidance\n\n${skill.guidance || "None."}\n`;
    archive.append(markdown, { name: `${folder}/SKILL.md` });
    for (const attachment of skill.attachments ?? []) {
      archive.append(Buffer.from(attachment.content, "base64"), {
        name: `${folder}/${basename(attachment.name)}`,
      });
    }
    void archive.finalize();
    return { name: `${folder}.zip`, stream };
  }

  private async checkAgentAvailability(
    agent: AgentCatalogRow,
  ): Promise<AgentAvailability> {
    if (agent.kind === "prompt" || agent.kind === "copilot-link") {
      return { ...agent, baseUrl: agent.baseUrl ?? "", executionPath: agent.executionPath ?? "", status: "available", error: null };
    }
    if (!agent.baseUrl || !agent.executionPath) {
      return { ...agent, baseUrl: "", executionPath: "", status: "unavailable", error: "REST endpoint is not configured." };
    }
    try {
      const response = await fetch(`${agent.baseUrl}/health`, {
        signal: AbortSignal.timeout(1500),
      });
      if (!response.ok) {
        return {
          ...agent,
          baseUrl: agent.baseUrl,
          executionPath: agent.executionPath,
          status: "unavailable",
          error: `Health endpoint returned HTTP ${response.status}.`,
        };
      }
      return {
        ...agent,
        baseUrl: agent.baseUrl,
        executionPath: agent.executionPath,
        status: "available",
        error: null,
      };
    } catch (error) {
      return {
        ...agent,
        baseUrl: agent.baseUrl,
        executionPath: agent.executionPath,
        status: "unavailable",
        error: error instanceof Error ? error.message : "Health check failed.",
      };
    }
  }

  private async assertResourceNotInUse(
    kind: "agent" | "skill",
    id: string,
    publicOnly = false,
  ): Promise<void> {
    if (kind === "skill") {
      const agents = await this.database.query<{ name: string }>(
        `SELECT name FROM agent_catalog
         WHERE is_active = TRUE AND skill_ids @> $1::jsonb
           AND ($2::boolean = FALSE OR visibility = 'public')
         LIMIT 1`,
        [JSON.stringify([id]), publicOnly],
      );
      if (agents.rows.length > 0) {
        throw new BadRequestException(
          publicOnly
            ? "공개 Agent에서 사용하는 Skill은 비공개로 변경할 수 없습니다."
            : "Agent에서 사용하는 Skill입니다. 연결을 해제한 뒤 삭제하거나 실행 방식을 변경하세요.",
        );
      }
    }
    const result = await this.database.query<Pick<WorkflowRow, "name" | "definition">>(
      "SELECT name, definition FROM workflows WHERE ($1::boolean = FALSE OR visibility = 'public')",
      [publicOnly],
    );
    for (const workflow of result.rows) {
      const definition = normalizeWorkflowDefinition(workflow.definition);
      if (definition.stages.some((stage) =>
        stage.nodes.some((node) =>
          node.kind === "agent"
            ? kind === "agent" && node.agent === id
            : node.kind === "skill" && kind === "skill" && node.skill === id)
      )) {
        throw new BadRequestException(
          publicOnly
            ? "공개 Workflow에서 사용하는 항목은 비공개로 변경할 수 없습니다."
            : "Workflow에서 사용하는 항목입니다. 연결을 해제한 뒤 삭제하거나 실행 방식을 변경하세요.",
        );
      }
    }
  }

  private async assertAgentNotUsedOutsideStage(
    id: string,
    stageId: AgentInput["stageId"],
  ): Promise<void> {
    const result = await this.database.query<Pick<WorkflowRow, "name" | "definition">>(
      "SELECT name, definition FROM workflows",
    );
    for (const workflow of result.rows) {
      const definition = normalizeWorkflowDefinition(workflow.definition);
      if (definition.stages.some((stage) =>
        stage.id !== stageId &&
        stage.nodes.some((node) => node.kind === "agent" && node.agent === id)
      )) {
        throw new BadRequestException(
          `Agent is used in Workflow "${workflow.name}". Remove it from the Workflow before changing its stage type.`,
        );
      }
    }
  }

  private assertAgentSkills(
    agent: Pick<AgentInput, "name" | "skillIds">,
    skills: Skill[],
    visibility: ResourceVisibility,
  ): void {
    for (const id of agent.skillIds ?? []) {
      const skill = skills.find((item) => item.id === id && item.isActive);
      if (!skill) throw new BadRequestException(`연결된 Skill을 사용할 수 없습니다: ${id}`);
      if (skill.kind === "mapping") {
        throw new BadRequestException(`매핑 Skill은 Workflow 노드로 연결하세요: ${skill.name}`);
      }
      if (visibility === "public" && skill.visibility === "private") {
        throw new BadRequestException(`공개 Agent에는 공개 Skill만 연결할 수 있습니다: ${skill.name}`);
      }
    }
  }

  private async assertWorkflowResources(
    definition: WorkflowDefinition,
    actor: AuthUser,
    visibility: ResourceVisibility,
    catalog?: AgentCatalogRow[],
  ): Promise<Skill[]> {
    const agents = catalog ?? await this.getAgentCatalog(actor);
    const skills = await this.listSkills(actor);
    const agentsById = new Map(agents.map((agent) => [agent.id, agent]));
    for (const stage of definition.stages) {
      for (const node of stage.nodes) {
        if (node.kind === "transform") {
          if (node.mode === "llm" && !node.model) {
            throw new BadRequestException("LLM 변환 노드에는 모델을 선택하세요.");
          }
          continue;
        }
        if (node.kind === "skill") {
          const skill = skills.find((item) => item.id === node.skill);
          if (!skill) throw new BadRequestException(`Skill을 사용할 수 없습니다: ${node.skill}`);
          if (skill.kind === "document") {
            throw new BadRequestException("문서 Skill은 Workflow 노드가 아니라 Prompt Agent에 연결하세요.");
          }
          if (skill.kind === "mapping" && node.inputMappings?.length) {
            throw new BadRequestException("매핑 Skill은 Skill에 저장된 변환 규칙을 사용합니다.");
          }
          if (skill.kind === "rest" && node.inputMappings?.some((mapping) =>
            !["path", "query", "body"].includes(mapping.target.split(".")[0]!))) {
            throw new BadRequestException("REST Skill 입력 매핑의 대상은 path, query, body로 시작해야 합니다.");
          }
          if (visibility === "public" && skill.visibility === "private") {
            throw new BadRequestException(`공개 Workflow에는 공개 Skill만 연결할 수 있습니다: ${skill.name}`);
          }
          continue;
        }
        const agent = agentsById.get(node.agent);
        if (!agent) {
          throw new BadRequestException(`Agent "${node.agent}" is not registered.`);
        }
        if (agent.kind === "copilot-link") {
          throw new BadRequestException("Copilot Studio 링크는 Workflow에서 실행할 수 없습니다.");
        }
        if (visibility === "public" && agent.visibility === "private") {
          throw new BadRequestException(`공개 Workflow에는 공개 Agent만 연결할 수 있습니다: ${agent.name}`);
        }
        if (agent.kind === "prompt") {
          this.assertAgentSkills(agent, skills, visibility === "public" ? "public" : agent.visibility);
        }
        if (!stage.id || stage.id.trim().length === 0) {
          throw new BadRequestException("Workflow stage ID is required.");
        }
      }
    }
    return skills;
  }

  async getAgentSettings(actor: AuthUser): Promise<AgentSettingsMap> {
    const result = await this.database.query<AgentSettingsRow>(
      `SELECT agent_id AS "agentId", settings
       FROM agent_settings
       WHERE owner_id = $1 OR visibility = 'public'
       ORDER BY CASE WHEN owner_id = $1 THEN 1 ELSE 0 END`,
      [actor.id],
    );
    const settings = structuredClone(defaultAgentSettings);
    for (const row of result.rows) {
      switch (row.agentId) {
        case "planning":
          settings.planning = normalizeAgentSettings("planning", row.settings);
          break;
        case "design":
          settings.design = normalizeAgentSettings("design", row.settings);
          break;
        case "simulation":
          settings.simulation = normalizeAgentSettings("simulation", row.settings);
          break;
        case "implementation":
          settings.implementation = normalizeAgentSettings("implementation", row.settings);
          break;
        case "validation":
          settings.validation = normalizeAgentSettings("validation", row.settings);
          break;
        default:
          throw new Error(`Unknown Agent settings entry: ${row.agentId}.`);
      }
    }
    return settings;
  }

  async updateAgentSettings(
    agentId: string,
    value: unknown,
    actor: AuthUser,
    visibility: ResourceVisibility = "private",
  ): Promise<AgentSettingsMap[WorkflowAgentId]> {
    let settings: AgentSettingsMap[WorkflowAgentId];
    switch (agentId) {
      case "planning":
        settings = normalizeAgentSettings("planning", value);
        break;
      case "design":
        settings = normalizeAgentSettings("design", value);
        break;
      case "simulation":
        settings = normalizeAgentSettings("simulation", value);
        break;
      case "implementation":
        settings = normalizeAgentSettings("implementation", value);
        break;
      case "validation":
        settings = normalizeAgentSettings("validation", value);
        break;
      default:
        throw new NotFoundException("Agent not found.");
    }
    await this.database.query(
      `INSERT INTO agent_settings
        (agent_id, settings, owner_id, visibility, created_by_id, updated_by_id, updated_at)
       VALUES ($1, $2::jsonb, $3, $4, $3, $3, NOW())
       ON CONFLICT (agent_id, owner_id)
       DO UPDATE SET settings = EXCLUDED.settings, visibility = EXCLUDED.visibility,
                     updated_by_id = EXCLUDED.updated_by_id, updated_at = NOW()`,
      [agentId, JSON.stringify(settings), actor.id, visibility],
    );
    await this.accounts.audit(actor, "agent-setting", agentId, "update", {
      settings,
      visibility,
    });
    return settings;
  }

  async getCommonAgentGuidance(actor: AuthUser): Promise<{ guidance: string }> {
    const result = await this.database.query<{ guidance: string }>(
      `SELECT guidance
       FROM agent_common_guidance
       WHERE owner_id = $1 OR visibility = 'public'
       ORDER BY CASE WHEN owner_id = $1 THEN 1 ELSE 0 END
       LIMIT 1`,
      [actor.id],
    );
    return { guidance: result.rows[0]?.guidance ?? "" };
  }

  async updateCommonAgentGuidance(
    value: unknown,
    actor: AuthUser,
    visibility: ResourceVisibility = "private",
  ): Promise<{ guidance: string }> {
    if (typeof value !== "string" || value.length > 4000) {
      throw new BadRequestException(
        "Common Agent guidance must be a string of 4000 characters or fewer.",
      );
    }
    const guidance = value.trim();
    await this.database.query(
      `INSERT INTO agent_common_guidance
        (id, guidance, owner_id, visibility, created_by_id, updated_by_id, updated_at)
       VALUES ($1, $2, $1, $3, $1, $1, NOW())
       ON CONFLICT (owner_id)
       DO UPDATE SET guidance = EXCLUDED.guidance, visibility = EXCLUDED.visibility,
                     updated_by_id = EXCLUDED.updated_by_id, updated_at = NOW()`,
      [actor.id, guidance, visibility],
    );
    await this.accounts.audit(actor, "agent-guidance", actor.id, "update", {
      guidance,
      visibility,
    });
    return { guidance };
  }

  async getDashboard(actor: AuthUser): Promise<DashboardData> {
    const [workflows, recentRuns] = await Promise.all([
      this.listWorkflows(actor),
      this.listRecentRuns(actor),
    ]);

    return {
      workflows,
      recentRuns,
      counts: {
        workflows: workflows.length,
        activeWorkflows: workflows.filter((workflow) => workflow.status === "active")
          .length,
        recentRuns: recentRuns.length,
      },
    };
  }

  async listWorkflows(actor: AuthUser): Promise<Workflow[]> {
    const result = await this.database.query<WorkflowRow>(
      `SELECT w.id, w.name, w.description, w.status, w.version, w.definition,
              w.created_at AS "createdAt", w.updated_at AS "updatedAt",
              w.visibility, w.created_by_id AS "createdById",
              w.updated_by_id AS "updatedById"
       FROM workflows w
       WHERE w.visibility = 'public' OR w.created_by_id = $1
       ORDER BY w.updated_at DESC`,
      [actor.id],
    );
    return result.rows.map(mapWorkflow);
  }

  async createWorkflow(input: CreateWorkflowDto, actor: AuthUser, requestId?: string): Promise<Workflow> {
    const definition = normalizeWorkflowDefinition(
      input.definition ?? emptyWorkflowDefinition,
    );
    await this.assertWorkflowResources(definition, actor, input.visibility);
    const id = randomUUID();
    const result = await this.database.query<WorkflowRow>(
      `INSERT INTO workflows
        (id, name, description, definition, visibility, created_by_id, updated_by_id, claw_request_id)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $6, $7)
       ON CONFLICT (created_by_id, claw_request_id) DO UPDATE
         SET claw_request_id = EXCLUDED.claw_request_id
       RETURNING id, name, description, status, version, definition,
                 created_at AS "createdAt", updated_at AS "updatedAt",
                 visibility, created_by_id AS "createdById",
                 updated_by_id AS "updatedById"`,
      [
        id,
        input.name,
        input.description?.trim() ?? "",
        JSON.stringify(definition),
        input.visibility,
        actor.id,
        requestId ?? null,
      ],
    );
    const created = mapWorkflow(result.rows[0]!);
    if (created.id === id) await this.accounts.audit(actor, "workflow", created.id, "create", created);
    return created;
  }

  async deleteWorkflow(workflowId: string, actor: AuthUser): Promise<{ deleted: true }> {
    const current = await this.getWorkflowRow(workflowId);
    this.accounts.assertOwner(actor, current, "Workflow");
    const result = await this.database.query(
      "DELETE FROM workflows WHERE id = $1",
      [workflowId],
    );
    if (result.rowCount === 0) throw new NotFoundException("Workflow not found.");
    await this.accounts.audit(actor, "workflow", workflowId, "delete", current);
    return { deleted: true };
  }

  async updateWorkflowDefinition(
    workflowId: string,
    input: UpdateWorkflowDefinitionDto,
    actor: AuthUser,
  ): Promise<Workflow> {
    const current = await this.getWorkflowRow(workflowId);
    this.accounts.assertOwner(actor, current, "Workflow");
    const definition = normalizeWorkflowDefinition(input.definition);
    await this.assertWorkflowResources(definition, actor, input.visibility ?? current.visibility);
    const result = await this.database.query<WorkflowRow>(
      `UPDATE workflows
       SET name = $5, description = $6, definition = $2::jsonb,
           visibility = $3, updated_by_id = $4,
           version = version + 1, updated_at = NOW()
       WHERE id = $1
       RETURNING id, name, description, status, version, definition,
                 created_at AS "createdAt", updated_at AS "updatedAt",
                 visibility, created_by_id AS "createdById",
                 updated_by_id AS "updatedById"`,
      [
        workflowId,
        JSON.stringify(definition),
        input.visibility ?? current.visibility,
        actor.id,
        input.name?.trim() ?? current.name,
        input.description?.trim() ?? current.description,
      ],
    );
    if (result.rowCount === 0) throw new NotFoundException("Workflow not found");
    const updated = mapWorkflow(result.rows[0]!);
    await this.accounts.audit(actor, "workflow", workflowId, "update", updated);
    return updated;
  }

  async listWorkflowRuns(workflowId: string, actor: AuthUser): Promise<WorkflowRun[]> {
    const workflow = await this.getWorkflowRow(workflowId);
    if (!this.accounts.canRead(actor, workflow)) {
      throw new NotFoundException("Workflow not found");
    }
    const result = await this.database.query<RunRow>(
      `SELECT r.id, r.workflow_id AS "workflowId", w.name AS "workflowName",
              r.workflow_version AS "workflowVersion", r.status,
              r.started_at AS "startedAt", r.finished_at AS "finishedAt",
              r.error_summary AS "errorSummary", r.input, r.output,
              r.executed_by_id AS "executedById"
       FROM workflow_runs r
       JOIN workflows w ON w.id = r.workflow_id
       WHERE r.workflow_id = $1
       ORDER BY r.started_at DESC
       LIMIT 20`,
      [workflowId],
    );
    if (result.rows.length === 0) return [];
    const ids = result.rows.map((row) => row.id);
    const steps = await this.database.query<RunStepWithRunIdRow>(
      `SELECT id, run_id AS "runId", sequence, agent, status, input, output,
              error_summary AS "errorSummary", started_at AS "startedAt",
              finished_at AS "finishedAt"
       FROM workflow_run_steps
       WHERE run_id = ANY($1::uuid[])
       ORDER BY sequence`,
      [ids],
    );
    const stepsByRun = new Map<string, WorkflowRunStep[]>();
    for (const step of steps.rows) {
      const runSteps = stepsByRun.get(step.runId) ?? [];
      runSteps.push(mapRunStep(step));
      stepsByRun.set(step.runId, runSteps);
    }
    return result.rows.map((row) => ({
      ...mapRun(row),
      steps: stepsByRun.get(row.id) ?? [],
    }));
  }

  async runWorkflow(
    workflowId: string,
    input: WorkflowRunInput,
    actor: AuthUser,
  ): Promise<WorkflowRun> {
    const workflowRow = await this.getWorkflowRow(workflowId);
    if (!this.accounts.canRead(actor, workflowRow)) {
      throw new NotFoundException("Workflow not found");
    }
    const definition = normalizeWorkflowDefinition(workflowRow.definition);
    const agentCatalog = await this.getAgentCatalog(actor);
    const skills = await this.assertWorkflowResources(definition, actor, workflowRow.visibility, agentCatalog);
    if (!definition.stages.some((stage) => stage.nodes.length > 0)) {
      throw new BadRequestException("Workflow has no configured nodes.");
    }

    const agentOptions = await this.getAgentSettings(actor);
    const runId = randomUUID();
    await this.database.query(
      `INSERT INTO workflow_runs
        (id, workflow_id, workflow_version, status, input, executed_by_id, executed_by_profile)
       VALUES ($1, $2, $3, 'running', $4::jsonb, $5, $6::jsonb)`,
      [runId, workflowId, workflowRow.version, JSON.stringify(input), actor.id, JSON.stringify(actor)],
    );
    await this.accounts.audit(actor, "workflow-run", runId, "run", {
      workflowId,
      input,
    });

    const agentsById = new Map(agentCatalog.map((agent) => [agent.id, agent]));
    const skillsById = new Map(skills.map((skill) => [skill.id, skill]));
    const outputs: PrototypeRunOutput = { steps: {} };
    let sequence = 0;

    for (const stage of definition.stages) {
      const selectedKnowledgeAgents = new Set(stage.knowledgeAgentIds);
      const knowledgeContext = knowledgeAgents
        .filter((agent) => selectedKnowledgeAgents.has(agent.id))
        .map(({ id, type, name, description, guidance }) => ({
          id,
          type,
          name,
          description,
          guidance,
        }));
      for (const node of stage.nodes) {
        sequence += 1;
        const stepId = randomUUID();
        const templateStage = workflowStages.find((item) => item.id === stage.id);
        const stageLabel = stage.name ?? templateStage?.label ?? stage.id;
        const agent = node.kind === "agent" ? agentsById.get(node.agent) : undefined;
        const skill = node.kind === "skill" ? skillsById.get(node.skill) : undefined;
        const agentName =
          node.kind === "agent"
            ? `${stageLabel} · ${agent!.name}`
            : node.kind === "skill"
              ? `${stageLabel} · Skill: ${skill?.name ?? node.skill}`
              : `${stageLabel} · Transform`;
        const stepStartedAt = new Date().toISOString();
        let stepInput: Record<string, unknown> = {};

        try {
          let stepOutput: Record<string, unknown>;
          if (node.kind === "transform") {
            const transformSource = { input, steps: outputs.steps ?? {} };
            stepInput = node.inputMappings?.length ? {} : transformSource;
            for (const mapping of node.inputMappings ?? []) {
              setPath(stepInput, mapping.target, getPath(mapping.source, input, outputs.steps ?? {}));
            }
            if (node.mode === "llm") {
              const llmResult = await this.llm.run({
                model: node.model as Parameters<LlmRunService["run"]>[0]["model"],
                system: [
                  node.instructions || "입력을 다음 단계가 사용할 수 있는 JSON 객체로 변환하세요.",
                  "JSON 객체만 출력하세요. 설명이나 마크다운은 출력하지 마세요.",
                ].join("\n\n"),
                user: JSON.stringify(stepInput),
              }, actor, []);
              const parsed = JSON.parse(llmResult.content) as unknown;
              if (!isRecord(parsed)) throw new Error("LLM 변환 결과는 JSON 객체여야 합니다.");
              stepOutput = parsed;
            } else {
              stepOutput = applyWorkflowTransform(node.rules ?? [], transformSource);
            }
          } else if (node.kind === "skill") {
            if (!skill) throw new Error(`Skill "${node.skill}" is not registered.`);
            stepInput = { kind: skill.kind };
            stepOutput = {};
            if (skill.kind === "mapping") {
              for (const mapping of skill.mapping) {
                const value = getPath(mapping.source, input, outputs.steps ?? {});
                setPath(stepOutput, mapping.target, value);
              }
            } else {
              if (skill.kind === "document") {
                throw new Error("문서 Skill은 Workflow 노드가 아니라 Prompt Agent에 연결하세요.");
              }
              stepInput = {};
              for (const mapping of node.inputMappings ?? []) {
                setPath(stepInput, mapping.target, getPath(mapping.source, input, outputs.steps ?? {}));
              }
              if (stepInput.path !== undefined && !isRecord(stepInput.path)) {
                throw new Error("Skill path input must be an object.");
              }
              if (stepInput.query !== undefined && !isRecord(stepInput.query)) {
                throw new Error("Skill query input must be an object.");
              }
              const invocation = await invokeRestSkill(skill, {
                path: isRecord(stepInput.path) ? stepInput.path : undefined,
                query: isRecord(stepInput.query) ? stepInput.query : undefined,
                body: stepInput.body,
              });
              if (!invocation.ok) {
                throw new Error(`Skill "${skill.name}" failed (${invocation.status ?? "connection"}): ${JSON.stringify(invocation.body)}`);
              }
              stepOutput = isRecord(invocation.body) ? invocation.body : { data: invocation.body };
            }
          } else {
            const designOutput = outputs.design;
            if (node.inputMappings?.length) {
              for (const mapping of node.inputMappings) {
                const value = getPath(mapping.source, input, outputs.steps ?? {});
                setPath(stepInput, mapping.target, value);
              }
            } else {
              switch (node.agent) {
                case "planning":
                  stepInput = { requirements: input.requirements };
                  break;
                case "design":
                  stepInput = {
                    requirements: isRecord(outputs.planning?.requirements)
                      ? outputs.planning.requirements
                      : input.requirements,
                  };
                  break;
                case "simulation":
                  if (!designOutput || typeof designOutput.urdf !== "string") {
                    throw new Error(`${agent!.name} requires an earlier design Agent result.`);
                  }
                  stepInput = { urdf: designOutput.urdf, scenario: input.scenario };
                  break;
                case "implementation":
                  if (!designOutput || typeof designOutput.urdf !== "string") {
                    throw new Error(`${agent!.name} requires an earlier design Agent result.`);
                  }
                  stepInput = {
                    urdf: designOutput.urdf,
                    simulation: outputs.simulation ?? null,
                    requirements: input.requirements,
                  };
                  break;
                case "validation":
                  if (!designOutput || typeof designOutput.urdf !== "string") {
                    throw new Error(`${agent!.name} requires an earlier design Agent result.`);
                  }
                  stepInput = { urdf: designOutput.urdf };
                  break;
                default:
                  stepInput = { ...input };
                  break;
              }
            }
            const builtin = workflowAgents.find((item) => item.id === node.agent);
            if (builtin) {
              if (builtin.id === "design") {
                const containerEngine = this.config.get<string>(
                  "CONTAINER_DESIGN_AGENT_ENGINE",
                );
                if (
                  containerEngine &&
                  containerEngine !== "template" &&
                  containerEngine !== "claude-cli"
                ) {
                  throw new Error(
                    "CONTAINER_DESIGN_AGENT_ENGINE must be 'claude-cli' or 'template'.",
                  );
                }
                stepInput.options = containerEngine
                  ? { ...agentOptions.design, engine: containerEngine }
                  : agentOptions.design;
              } else {
                stepInput.options = agentOptions[builtin.id];
              }
            }
            if (knowledgeContext.length > 0) {
              stepInput.knowledgeContext = knowledgeContext;
            }
            const agentGuidance = agent!.guidance?.trim() ?? "";
            if (agentGuidance) {
              stepInput.agentGuidance = agentGuidance;
            }
            const customGuidance =
              node.kind === "agent" ? node.customGuidance?.trim() ?? "" : "";
            if (customGuidance) {
              stepInput.customGuidance = customGuidance;
            }
            if (agentGuidance || customGuidance) {
              stepInput.instructionContext = [
                ...(agentGuidance
                  ? [{ type: "agent", source: `${agent!.name} Agent 지침`, guidance: agentGuidance }]
                  : []),
                ...(customGuidance
                  ? [{ type: "custom", source: `${stageLabel} · ${agent!.name}`, guidance: customGuidance }]
                  : []),
              ];
            }
            stepOutput = agent!.kind === "prompt"
              ? { ...await this.llm.runAgent(
                  agent!,
                  stepInput,
                  actor,
                  skills,
                  [customGuidance, ...knowledgeContext.map((item) => item.guidance)].filter(Boolean).join("\n\n"),
                ) }
              : await callRestAgent(agent!, stepInput);
            if (
              node.agent === "design" &&
              (typeof stepOutput.urdf !== "string" || stepOutput.urdf.length === 0)
            ) {
              throw new Error("Design Agent response did not contain a URDF string.");
            }
            if (node.agent === "validation" && stepOutput.valid !== true) {
              throw new Error("URDF validation did not pass.");
            }
            stepOutput.evidence = {
              stageId: stage.id,
              stageName: stageLabel,
              agentId: node.agent,
              agentName: agent!.name,
              appliedInstructions: [
                ...(agentGuidance
                  ? [{ source: `${agent!.name} Agent 지침`, guidance: agentGuidance }]
                  : []),
                ...(node.customGuidance?.trim()
                  ? [{ source: "단계 커스텀 지침", guidance: node.customGuidance.trim() }]
                  : []),
                ...knowledgeContext.map(({ name, guidance }) => ({
                  source: name,
                  guidance,
                })),
              ],
              inputFields: Object.keys(stepInput).sort(),
            };
          }

          await this.database.query(
            `INSERT INTO workflow_run_steps
              (id, run_id, sequence, agent, status, input, output, started_at, finished_at)
             VALUES ($1, $2, $3, $4, 'succeeded', $5::jsonb, $6::jsonb, $7, NOW())`,
            [
              stepId,
              runId,
              sequence,
              agentName,
              JSON.stringify(stepInput),
              JSON.stringify(stepOutput),
              stepStartedAt,
            ],
          );
          outputs.steps![node.id] = stepOutput;
          if (node.kind === "agent") {
            const outputKey =
              stage.id === "model-simulation" ? "simulation" : stage.id;
            outputs[outputKey] = stepOutput;
            if (agent!.isBuiltin) {
              outputs[node.agent] = stepOutput;
              outputs.steps![`${node.agent}-agent`] = stepOutput;
            }
          } else if (node.kind === "skill") {
            outputs.steps![node.skill] = stepOutput;
          }
        } catch (error) {
          const errorSummary =
            error instanceof Error ? error.message : "Workflow node failed.";
          await this.database.query(
            `INSERT INTO workflow_run_steps
              (id, run_id, sequence, agent, status, input, error_summary, started_at, finished_at)
             VALUES ($1, $2, $3, $4, 'failed', $5::jsonb, $6, $7, NOW())`,
            [
              stepId,
              runId,
              sequence,
              agentName,
              JSON.stringify(stepInput),
              errorSummary,
              stepStartedAt,
            ],
          );
          await this.database.query(
            `UPDATE workflow_runs
             SET status = 'failed', error_summary = $2, finished_at = NOW(),
                 output = $3::jsonb
             WHERE id = $1`,
            [runId, `${agentName}: ${errorSummary}`, JSON.stringify(outputs)],
          );
          return (await this.getRun(runId))!;
        }
      }
    }

    await this.database.query(
      `UPDATE workflow_runs
       SET status = 'succeeded', output = $2::jsonb, finished_at = NOW()
       WHERE id = $1`,
      [runId, JSON.stringify(outputs)],
    );
    return (await this.getRun(runId))!;
  }

  private async listRecentRuns(actor: AuthUser): Promise<WorkflowRun[]> {
    const result = await this.database.query<RunRow>(
      `SELECT r.id, r.workflow_id AS "workflowId", w.name AS "workflowName",
              r.workflow_version AS "workflowVersion", r.status,
              r.started_at AS "startedAt", r.finished_at AS "finishedAt",
              r.error_summary AS "errorSummary", r.input, r.output,
              r.executed_by_id AS "executedById"
       FROM workflow_runs r
       JOIN workflows w ON w.id = r.workflow_id
       WHERE w.visibility = 'public' OR w.created_by_id = $1
       ORDER BY r.started_at DESC
       LIMIT 8`,
      [actor.id],
    );
    return result.rows.map(mapRun);
  }

  private async getWorkflowRow(workflowId: string): Promise<WorkflowRow> {
    const result = await this.database.query<WorkflowRow>(
      `SELECT id, name, description, status, version, definition,
              created_at AS "createdAt", updated_at AS "updatedAt",
              visibility, created_by_id AS "createdById",
              updated_by_id AS "updatedById"
       FROM workflows
       WHERE id = $1`,
      [workflowId],
    );
    if (result.rowCount === 0) throw new NotFoundException("Workflow not found.");
    return result.rows[0]!;
  }

  private async getRun(runId: string): Promise<WorkflowRun | null> {
    const result = await this.database.query<RunRow>(
      `SELECT r.id, r.workflow_id AS "workflowId", w.name AS "workflowName",
              r.workflow_version AS "workflowVersion", r.status,
              r.started_at AS "startedAt", r.finished_at AS "finishedAt",
              r.error_summary AS "errorSummary", r.input, r.output
       FROM workflow_runs r
       JOIN workflows w ON w.id = r.workflow_id
       WHERE r.id = $1`,
      [runId],
    );
    const row = result.rows[0];
    if (!row) return null;
    const steps = await this.database.query<RunStepRow>(
      `SELECT id, sequence, agent, status, input, output,
              error_summary AS "errorSummary", started_at AS "startedAt",
              finished_at AS "finishedAt"
       FROM workflow_run_steps
       WHERE run_id = $1
       ORDER BY sequence`,
      [runId],
    );
    return { ...mapRun(row), steps: steps.rows.map(mapRunStep) };
  }
}
