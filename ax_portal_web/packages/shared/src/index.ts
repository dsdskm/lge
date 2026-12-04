export type WorkflowStatus = "draft" | "active" | "archived";
export type WorkflowRunStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export const workflowStages = [
  { id: "planning", label: "기획" },
  { id: "design", label: "설계" },
  { id: "model-simulation", label: "모델/시뮬" },
  { id: "implementation", label: "구현" },
  { id: "validation", label: "검증" },
] as const;

export type WorkflowStageId = string;

export const knowledgeAgents = [
  {
    id: "knowledge-hw",
    type: "HW",
    name: "HW 지식 Agent",
    description: "보드, 연산 자원, 전원, 통신 및 센서·액추에이터 인터페이스를 고려합니다.",
    guidance:
      "보드·MCU/SoC, 연산·메모리·I/O, 전원 예산, 통신, 센서·액추에이터 인터페이스, 발열과 조달 제약을 확인하고 미확인 사양은 가정으로 표시합니다.",
  },
  {
    id: "knowledge-mechanical",
    type: "기구",
    name: "기구 지식 Agent",
    description: "기구 배치, 치수, 재료, 하중, 공차와 제작·정비성을 고려합니다.",
    guidance:
      "기구 배치, 치수, 재료, 하중, 공차, 조립·제작·정비성을 함께 검토하고 구조 가정과 검증이 필요한 항목을 구분합니다.",
  },
  {
    id: "knowledge-bsp",
    type: "BSP",
    name: "BSP 지식 Agent",
    description: "대상 보드의 BSP, OS·커널, 드라이버와 ROS 2 호환성을 고려합니다.",
    guidance:
      "대상 보드와 BSP, OS·커널, device tree, 드라이버, 부팅 설정, ROS 2 배포판 및 바이너리 호환성을 확인하고 확인되지 않은 버전은 명시합니다.",
  },
  {
    id: "knowledge-control",
    type: "제어",
    name: "제어 지식 Agent",
    description: "운동 모델, 센서 피드백, 제어 주기, 구동 한계와 안전 상태를 고려합니다.",
    guidance:
      "운동 모델, 센서 피드백, 제어 주기, 구동기 한계, 안정성, 튜닝과 정지 상태를 고려하고 시뮬레이션·실기 검증 항목을 분리합니다.",
  },
  {
    id: "knowledge-planning",
    type: "기획",
    name: "기획 지식 Agent",
    description: "요구사항 추적성, 가정, 수용 기준, 위험과 검증 계획을 고려합니다.",
    guidance:
      "요구사항과 산출물의 추적성, 가정, 수용 기준, 위험, 단계별 의존성과 검증 계획을 명시하고 누락된 요구사항은 질문으로 남깁니다.",
  },
] as const;

export type KnowledgeAgentId = (typeof knowledgeAgents)[number]["id"];

export const workflowAgents = [
  {
    id: "planning",
    stageId: "planning",
    name: "기획 Agent",
    description: "요구사항을 구조화하고 설계 입력과 검증 기준을 정리합니다.",
    port: 4324,
    executionPath: "/plan",
  },
  {
    id: "design",
    stageId: "design",
    name: "설계 Agent",
    description: "로봇 치수와 설계 브리프로 primitive URDF를 생성합니다.",
    port: 4321,
    executionPath: "/design",
  },
  {
    id: "simulation",
    stageId: "model-simulation",
    name: "모델/시뮬 Agent",
    description: "URDF 모델을 바탕으로 2D 차동구동 운동학을 계산합니다.",
    port: 4323,
    executionPath: "/simulate",
  },
  {
    id: "implementation",
    stageId: "implementation",
    name: "구현 Agent",
    description: "URDF에서 ROS 2 구동 패키지 초안과 설정 파일을 생성합니다.",
    port: 4325,
    executionPath: "/implement",
  },
  {
    id: "validation",
    stageId: "validation",
    name: "검증 Agent",
    description: "URDF 링크·조인트 구조와 운동학 트리를 검사합니다.",
    port: 4322,
    executionPath: "/validate",
  },
] as const;

export type WorkflowAgentId = (typeof workflowAgents)[number]["id"];

export interface PlanningAgentSettings {
  outputLanguage: "ko" | "en";
  detailLevel: "concise" | "detailed";
}

export interface DesignAgentSettings {
  engine: "claude-cli" | "template";
}

export interface SimulationAgentSettings {
  durationSec: number;
  linearVelocity: number;
  angularVelocity: number;
  timeStep: number;
}

export interface ImplementationAgentSettings {
  packageSuffix: string;
  rosDistro: string;
}

export interface ValidationAgentSettings {
  strictness: "standard" | "strict";
}

export interface AgentSettingsMap {
  planning: PlanningAgentSettings;
  design: DesignAgentSettings;
  simulation: SimulationAgentSettings;
  implementation: ImplementationAgentSettings;
  validation: ValidationAgentSettings;
}

export const defaultAgentSettings: AgentSettingsMap = {
  planning: { outputLanguage: "ko", detailLevel: "detailed" },
  design: { engine: "claude-cli" },
  simulation: {
    durationSec: 8,
    linearVelocity: 0.25,
    angularVelocity: 0.1,
    timeStep: 0.1,
  },
  implementation: { packageSuffix: "bringup", rosDistro: "jazzy" },
  validation: { strictness: "standard" },
};

export interface AgentAvailability {
  id: string;
  stageId: WorkflowStageId;
  name: string;
  description: string;
  guidance: string;
  baseUrl: string;
  executionPath: string;
  httpMethod?: SkillHttpMethod;
  restConfig?: SkillRestConfig;
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  isBuiltin: boolean;
  status: "available" | "unavailable";
  error: string | null;
  visibility?: ResourceVisibility;
  createdById?: string | null;
  updatedById?: string | null;
  kind?: "rest" | "prompt" | "copilot-link";
  model?: string | null;
  options?: AgentSamplingOptions;
  systemPrompt?: string;
  skillIds?: string[];
  attachments?: AgentAttachment[];
  linkUrl?: string | null;
}

export interface AgentAttachment {
  name: string;
  mimeType: string;
  size: number;
  content: string;
}

export interface AgentSamplingOptions {
  temperature?: number;
  topP?: number;
  frequencyPenalty?: number;
  maxCompletionTokens?: number;
}

export interface AgentInput {
  stageId: WorkflowStageId;
  name: string;
  description: string;
  guidance?: string;
  baseUrl?: string;
  executionPath?: string;
  httpMethod?: SkillHttpMethod;
  restConfig?: Partial<SkillRestConfig>;
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  visibility?: ResourceVisibility;
  kind?: "rest" | "prompt" | "copilot-link";
  model?: string;
  options?: AgentSamplingOptions;
  systemPrompt?: string;
  skillIds?: string[];
  attachments?: AgentAttachment[];
  linkUrl?: string;
}

export type SkillKind = "mapping" | "rest" | "document";

export type SkillHttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type SkillBodyType = "none" | "json" | "form" | "text";

export interface SkillRestConfig {
  headers: Record<string, string>;
  queryParams: Record<string, string>;
  bodyType: SkillBodyType;
  bodyTemplate: string;
  timeoutMs: number;
}

export interface Skill {
  id: string;
  name: string;
  description: string;
  guidance: string;
  kind: SkillKind;
  baseUrl: string | null;
  /** 경로 파라미터는 {name} 형식으로 쓴다. 예: /items/{itemId} */
  executionPath: string | null;
  httpMethod: SkillHttpMethod;
  restConfig: SkillRestConfig;
  /** 본문(body) 입력의 JSON Schema. bodyType 이 none 이면 쓰지 않는다. */
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  mapping: WorkMapping[];
  isActive: boolean;
  visibility?: ResourceVisibility;
  createdById?: string | null;
  updatedById?: string | null;
  markdown?: string;
  attachments?: AgentAttachment[];
}

export interface SkillInput {
  name: string;
  description: string;
  guidance?: string;
  kind: SkillKind;
  baseUrl?: string;
  executionPath?: string;
  httpMethod?: SkillHttpMethod;
  restConfig?: Partial<SkillRestConfig>;
  inputSchema?: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  mapping?: WorkMapping[];
  visibility?: ResourceVisibility;
  markdown?: string;
  attachments?: AgentAttachment[];
}

export type ToolSourceType = "url" | "file";

export interface LabTool {
  id: string;
  name: string;
  description: string;
  category: string | null;
  sourceType: ToolSourceType;
  url: string | null;
  fileName: string | null;
  fileSize: number | null;
  createdAt: string;
  updatedAt: string;
  visibility?: ResourceVisibility;
  createdById?: string | null;
  updatedById?: string | null;
}
export type FileLibraryKind = "tool" | "data";
export interface DataResource extends LabTool {
  tags: string[];
}

export type ContentKind = "article" | "post" | "resource" | "video";
export type ContentStatus = "draft" | "published";

export type DailyVideoTopic = "ai" | "robotics" | "humanoid";

export interface DailyVideoItem {
  id: string;
  videoId: string;
  type: "video";
  title: string;
  summary: string;
  source: string;
  publishedAt: string;
  imageUrl: string;
  imageAlt: string;
  linkUrl: string;
  label: string;
  accent: string;
  topic: DailyVideoTopic;
  durationSeconds: number;
}

export interface DailyVideoFeed {
  feed: string;
  updatedAt: string;
  items: DailyVideoItem[];
}

export type AccountRole = "master" | "user";

export interface AuthUser {
  id: string;
  name: string;
  mail: string;
  department: string;
  departmentCode: string;
  description: string;
  role: AccountRole;
}

export type AccountIdentity = Omit<AuthUser, "role">;

export interface PortalAccount extends AuthUser {
  isActive: boolean;
  isProtectedMaster: boolean;
  lastLoginAt: string;
  createdAt: string;
  updatedAt: string;
}

export const portalNavigation = [
  { id: "overview", href: "/", label: "Dashboard" },
  { id: "workspace", href: "/workspace", label: "내 Workspace" },
  { id: "contents", href: "/contents", label: "Contents" },
  { id: "workflows", href: "/workflows", label: "Workflows" },
  { id: "agents", href: "/agents", label: "Agents" },
  { id: "skills", href: "/skills", label: "Skills" },
  { id: "data", href: "/data", label: "Data" },
  { id: "tools", href: "/tools", label: "Tools" },
  { id: "board", href: "/board", label: "자유 게시판" },
  { id: "llm", href: "/llm", label: "LLM" },
] as const;

export type PortalMenuId = (typeof portalNavigation)[number]["id"];
export type PortalMenu = (typeof portalNavigation)[number] & { visible: boolean };

export const clawRewards = {
  login: 1, workflow: 5, agent: 5, skill: 5, tool: 5, data: 5, post: 5, comment: 1,
} as const;
export type ClawActivity = keyof typeof clawRewards;
export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export interface ClawEntry {
  eventKey: string;
  activity: ClawActivity;
  amount: number;
  createdAt: string;
}
export interface ClawHistory extends PageResult<ClawEntry> {
  balance: number;
}
export const commentTargetTypes = ["workflow", "agent", "skill", "tool", "data", "post"] as const;
export type CommentTargetType = (typeof commentTargetTypes)[number];
export interface ResourceComment {
  id: string;
  parentId: string | null;
  body: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  canEdit: boolean;
  canDelete: boolean;
}
export interface BoardPost {
  id: string;
  title: string;
  body: string;
  authorId: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  canDelete: boolean;
  visibility: ResourceVisibility;
  tags: string[];
  attachments: BoardAttachment[];
}
export type BoardPostSummary = Omit<BoardPost, "body" | "attachments">;
export interface BoardAttachment {
  id: string;
  name: string;
  mediaType: string;
  size: number;
  url: string;
}

export type ResourceVisibility = "public" | "private";

export interface ResourceOwnership {
  visibility: ResourceVisibility;
  createdById: string | null;
  updatedById: string | null;
  createdBy?: Pick<AuthUser, "id" | "name" | "mail" | "department"> | null;
  updatedBy?: Pick<AuthUser, "id" | "name" | "mail" | "department"> | null;
}

export interface PortalContent {
  id: string;
  kind: ContentKind;
  status: ContentStatus;
  title: string;
  summary: string;
  body: string;
  url: string | null;
  author: string;
  category: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  visibility: ResourceVisibility;
  createdById: string | null;
  updatedById: string | null;
}

export interface ContentInput {
  kind: ContentKind;
  status: ContentStatus;
  title: string;
  summary: string;
  body: string;
  url?: string;
  author: string;
  category?: string;
  visibility?: ResourceVisibility;
}

export interface WorkMapping {
  target: string;
  source: string;
}

export type WorkflowTransformOperation =
  | "copy"
  | "string"
  | "number"
  | "boolean"
  | "json"
  | "template"
  | "uppercase"
  | "lowercase"
  | "split"
  | "join";

export interface WorkflowTransformRule extends WorkMapping {
  operation?: WorkflowTransformOperation;
  argument?: string;
  fallback?: unknown;
  required?: boolean;
}

export interface WorkflowAgentNode {
  id: string;
  kind: "agent";
  agent: string;
  inputMappings?: WorkMapping[];
  customGuidance?: string;
}

export interface WorkflowSkillNode {
  id: string;
  kind: "skill";
  skill: string;
  inputMappings?: WorkMapping[];
}

export interface WorkflowTransformNode {
  id: string;
  kind: "transform";
  mode: "mapping" | "llm";
  rules?: WorkflowTransformRule[];
  inputMappings?: WorkMapping[];
  model?: string;
  instructions?: string;
}

export type WorkflowNode = WorkflowAgentNode | WorkflowSkillNode | WorkflowTransformNode;

function transformGetPath(source: Record<string, unknown>, path: string): unknown {
  const parts = path.split(".");
  let value: unknown = source;
  for (const part of parts) {
    if (typeof value !== "object" || value === null || Array.isArray(value) || !(part in value)) {
      return undefined;
    }
    value = (value as Record<string, unknown>)[part];
  }
  return value;
}

function transformSetPath(target: Record<string, unknown>, path: string, value: unknown) {
  const parts = path.split(".");
  let current = target;
  for (const part of parts.slice(0, -1)) {
    const next = current[part];
    if (typeof next !== "object" || next === null || Array.isArray(next)) {
      current[part] = {};
    }
    current = current[part] as Record<string, unknown>;
  }
  current[parts.at(-1)!] = value;
}

export function applyWorkflowTransform(
  rules: WorkflowTransformRule[],
  source: Record<string, unknown>,
): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const rule of rules) {
    let value = transformGetPath(source, rule.source);
    if (value === undefined || value === null) {
      if (rule.fallback !== undefined) value = rule.fallback;
      else if (rule.required) throw new Error(`필수 변환 입력이 없습니다: ${rule.source}`);
      else continue;
    }
    switch (rule.operation ?? "copy") {
      case "string": value = String(value); break;
      case "number": {
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) throw new Error(`숫자로 변환할 수 없습니다: ${rule.source}`);
        value = parsed;
        break;
      }
      case "boolean": {
        const normalized = String(value).trim().toLowerCase();
        if (!["true", "false", "1", "0", "yes", "no"].includes(normalized)) {
          throw new Error(`불리언으로 변환할 수 없습니다: ${rule.source}`);
        }
        value = ["true", "1", "yes"].includes(normalized);
        break;
      }
      case "json": {
        try { value = typeof value === "string" ? JSON.parse(value) : value; }
        catch { throw new Error(`JSON으로 변환할 수 없습니다: ${rule.source}`); }
        break;
      }
      case "template":
        value = (rule.argument ?? "").replace(/\{\{([^}]+)\}\}/g, (_match, path: string) =>
          String(transformGetPath(source, path.trim()) ?? ""),
        );
        break;
      case "uppercase": value = String(value).toUpperCase(); break;
      case "lowercase": value = String(value).toLowerCase(); break;
      case "split": value = String(value).split(rule.argument ?? ","); break;
      case "join": value = Array.isArray(value) ? value.join(rule.argument ?? ",") : String(value); break;
      case "copy": break;
    }
    transformSetPath(output, rule.target, value);
  }
  return output;
}

export interface WorkflowStage {
  id: string;
  name?: string;
  nodes: WorkflowNode[];
  knowledgeAgentIds: KnowledgeAgentId[];
}

export interface WorkflowDefinition {
  stages: WorkflowStage[];
}

const defaultNode = (id: string, agent: WorkflowAgentId): WorkflowAgentNode => ({
  id,
  kind: "agent",
  agent,
});

export const emptyWorkflowDefinition: WorkflowDefinition = {
  stages: [],
};

export const legacyWorkflowDefinition: WorkflowDefinition = {
  stages: [
    { id: "planning", nodes: [], knowledgeAgentIds: [] },
    { id: "design", nodes: [defaultNode("design-agent", "design")], knowledgeAgentIds: [] },
    { id: "model-simulation", nodes: [defaultNode("simulation-agent", "simulation")], knowledgeAgentIds: [] },
    { id: "implementation", nodes: [], knowledgeAgentIds: [] },
    { id: "validation", nodes: [defaultNode("validation-agent", "validation")], knowledgeAgentIds: [] },
  ],
};

export interface Workflow {
  id: string;
  name: string;
  description: string;
  status: WorkflowStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  definition: WorkflowDefinition;
  visibility: ResourceVisibility;
  createdById: string | null;
  updatedById: string | null;
}

export interface WorkflowRun {
  id: string;
  workflowId: string;
  workflowName?: string;
  workflowVersion: number;
  status: WorkflowRunStatus;
  startedAt: string;
  finishedAt: string | null;
  errorSummary: string | null;
  input?: WorkflowRunInput;
  output?: PrototypeRunOutput | null;
  steps?: WorkflowRunStep[];
  executedById?: string | null;
}

export type WorkflowRunInput = Record<string, unknown>;

export interface PrototypeRunInput {
  requirements: {
    robotName: string;
    designBrief: string;
    dimensions: {
      baseLength: number;
      baseWidth: number;
      bodyHeight: number;
      wheelRadius: number;
      wheelWidth: number;
      wheelTrack: number;
      chassisMass: number;
    };
  };
  scenario: {
    durationSec: number;
    linearVelocity: number;
    angularVelocity: number;
    timeStep: number;
    obstacles: Array<{ x: number; y: number; radius: number }>;
  };
}

export interface PrototypeRunOutput {
  [key: string]: unknown;
  planning?: Record<string, unknown>;
  design?: Record<string, unknown>;
  simulation?: Record<string, unknown>;
  implementation?: Record<string, unknown>;
  validation?: Record<string, unknown>;
  steps?: Record<string, Record<string, unknown>>;
}

export interface WorkflowRunStep {
  id: string;
  sequence: number;
  agent: string;
  status: WorkflowRunStatus;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  errorSummary: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface DashboardData {
  workflows: Workflow[];
  recentRuns: WorkflowRun[];
  counts: {
    workflows: number;
    activeWorkflows: number;
    recentRuns: number;
  };
}

export interface WorkspaceItem {
  id: string;
  name: string;
  description: string;
  visibility?: ResourceVisibility;
}

export interface WorkspaceData {
  workflows: WorkspaceItem[];
  agents: WorkspaceItem[];
  skills: WorkspaceItem[];
  tools: WorkspaceItem[];
}
