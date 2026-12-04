import { BadGatewayException, Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import {
  createSdkMcpServer,
  query,
  tool,
  type SDKResultMessage,
  type SDKResultSuccess,
} from "@anthropic-ai/claude-agent-sdk";
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Skill } from "@workflow/shared";
import { z } from "zod";
import {
  CLAUDE_CLI_MODEL_ALIASES,
  CLAUDE_CLI_MODEL_ID,
  isClaudeCliModel,
  LLM_MAX_TOOL_ROUNDS,
} from "./llm.constants.js";
import type {
  LlmConversationMessage,
  LlmRunRequest,
  LlmRunResult,
  SkillCallLog,
} from "./llm-run.service.js";
import {
  invokeRestSkill,
  resolveSkills,
  skillToolName,
  skillToolParameters,
  type RestCallArgs,
} from "./skill-tools.js";

const CLAUDE_AUTH_TIMEOUT_MS = 10_000;
const CLAUDE_STATUS_CACHE_MS = 15_000;
const CLAUDE_MCP_SERVER = "portal_skills";
const CLAUDE_AUTH_URL_TIMEOUT_MS = 15_000;

export interface ClaudeCliStatus {
  available: boolean;
  authenticated: boolean;
  message: string;
}

@Injectable()
export class ClaudeCliService {
  private readonly logger = new Logger(ClaudeCliService.name);
  private statusCache = new Map<string, { value: ClaudeCliStatus; expiresAt: number }>();
  private authenticationProcesses = new Map<string, ReturnType<typeof spawn>>();

  async status(userId: string): Promise<ClaudeCliStatus> {
    const cached = this.statusCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }

    const value = await this.checkAuthentication(userId);
    this.statusCache.set(userId, { value, expiresAt: Date.now() + CLAUDE_STATUS_CACHE_MS });
    return value;
  }

  async startAuthentication(userId: string): Promise<{ url: string | null; message: string }> {
    this.logger.log(`Claude 인증 시작: user=${hashUserId(userId)}, command=${claudeCommand()}`);
    const existing = this.authenticationProcesses.get(userId);
    if (existing) {
      this.logger.warn(`Claude 인증 중복 요청: user=${hashUserId(userId)}`);
      return { url: null, message: "Claude 인증이 진행 중입니다. 열린 인증 페이지를 완료해 주세요." };
    }
    const currentStatus = await this.checkAuthentication(userId);
    if (currentStatus.authenticated) {
      this.logger.log(`Claude 인증 건너뜀(연결됨): user=${hashUserId(userId)}`);
      this.statusCache.delete(userId);
      return { url: null, message: "이미 Claude 계정이 연결되어 있습니다." };
    }
    this.logger.log(`Claude 인증 상태: user=${hashUserId(userId)}, message=${currentStatus.message}`);

    const child = spawn(
      claudeCommand(),
      ["auth", "login", "--sso"],
      {
        env: await claudeEnvironment(userId),
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    this.authenticationProcesses.set(userId, child);
    this.logger.log(`Claude 인증 프로세스 시작: user=${hashUserId(userId)}, pid=${child.pid ?? "unknown"}`);

    return new Promise((resolve) => {
      let output = "";
      let settled = false;
      const finish = (url: string | null, message: string) => {
        if (settled) return;
        settled = true;
        resolve({ url, message });
      };
      const capture = (chunk: string) => {
        output += chunk;
        const url = output.match(/https:\/\/[^\s"'<>]+/)?.[0] ?? null;
        this.logger.debug(
          `Claude 인증 출력: user=${hashUserId(userId)}, text=${redactClaudeOutput(chunk)}`,
        );
        if (url) {
          this.logger.log(`Claude 인증 URL 수신: user=${hashUserId(userId)}`);
          finish(url, "브라우저에서 Claude 계정 인증을 완료해 주세요.");
        }
      };
      child.stdout?.setEncoding("utf8");
      child.stderr?.setEncoding("utf8");
      child.stdout?.on("data", capture);
      child.stderr?.on("data", capture);
      child.on("error", (error: NodeJS.ErrnoException) => {
        this.authenticationProcesses.delete(userId);
        this.logger.error(
          `Claude 인증 프로세스 오류: user=${hashUserId(userId)}, code=${error.code ?? "unknown"}`,
          error.stack,
        );
        finish(null, error.code === "ENOENT"
          ? "API 컨테이너에 Claude Code CLI 가 설치되어 있지 않습니다."
          : "Claude 인증을 시작하지 못했습니다.");
      });
      child.on("close", (code) => {
        this.authenticationProcesses.delete(userId);
        this.statusCache.delete(userId);
        this.logger.log(`Claude 인증 프로세스 종료: user=${hashUserId(userId)}, code=${code}`);
        if (!settled) {
          finish(null, code === 0
            ? "Claude 인증이 완료되었습니다."
            : "Claude 인증이 완료되지 않았습니다. 다시 시도해 주세요.");
        }
      });
      setTimeout(() => {
        if (!settled) {
          this.logger.warn(
            `Claude 인증 URL 대기 시간 초과: user=${hashUserId(userId)}, output=${redactClaudeOutput(output)}`,
          );
        }
        finish(null, "Claude 인증 URL을 받지 못했습니다. 잠시 후 연결 상태를 확인해 주세요.");
      }, CLAUDE_AUTH_URL_TIMEOUT_MS).unref();
    });
  }

  async disconnect(userId: string): Promise<void> {
    this.authenticationProcesses.get(userId)?.kill("SIGTERM");
    this.authenticationProcesses.delete(userId);
    await rm(claudeConfigDirectory(userId), { recursive: true, force: true });
    this.statusCache.delete(userId);
  }

  async run(
    request: LlmRunRequest,
    allSkills: Skill[],
    userId: string,
  ): Promise<LlmRunResult> {
    const status = await this.status(userId);
    if (!status.available) {
      throw new ServiceUnavailableException(status.message);
    }
    if (!status.authenticated) {
      throw new ServiceUnavailableException(status.message);
    }

    const selected = resolveSkills(request.skillIds ?? [], allSkills);
    const selectedModel =
      request.model && isClaudeCliModel(request.model)
        ? request.model
        : CLAUDE_CLI_MODEL_ID;
    const toolCalls: SkillCallLog[] = [];
    const tools = selected.map((skill) => createClaudeSkillTool(skill, toolCalls));
    const mcpServer = tools.length
      ? createSdkMcpServer({ name: CLAUDE_MCP_SERVER, version: "1.0.0", tools })
      : undefined;
    const allowedTools = tools.map(
      (item) => `mcp__${CLAUDE_MCP_SERVER}__${item.name}`,
    );
    const env = await claudeEnvironment(userId);
    const prompt = formatClaudeConversation(request.messages ?? [
      { role: "user", content: request.user ?? "" },
    ]);

    let result: SDKResultMessage | null = null;
    try {
      const session = query({
        prompt,
        options: {
          cwd: tmpdir(),
          env,
          model: CLAUDE_CLI_MODEL_ALIASES[selectedModel],
          maxTurns: LLM_MAX_TOOL_ROUNDS,
          persistSession: false,
          permissionMode: "dontAsk",
          settingSources: [],
          systemPrompt: request.system?.trim() || undefined,
          tools: [],
          allowedTools,
          mcpServers: mcpServer ? { [CLAUDE_MCP_SERVER]: mcpServer } : {},
        },
      });

      for await (const message of session) {
        if (message.type === "result") {
          result = message;
        }
      }
    } catch (error) {
      if (error instanceof ServiceUnavailableException || error instanceof BadGatewayException) {
        throw error;
      }
      const detail = error instanceof Error ? error.message : "알 수 없는 오류";
      throw new BadGatewayException(`Claude CLI 실행 실패: ${detail.slice(0, 800)}`);
    }

    if (!result) {
      throw new BadGatewayException("Claude CLI 가 결과를 반환하지 않았습니다.");
    }
    if (result.subtype !== "success") {
      const detail = result.errors[0] || `요청이 ${result.subtype} 상태로 종료되었습니다.`;
      throw new BadGatewayException(`Claude CLI 요청 실패: ${detail.slice(0, 800)}`);
    }

    return {
      model: selectedModel,
      resolvedModel: resolvedModelName(result.modelUsage),
      content: result.result,
      finishReason: result.stop_reason,
      rounds: result.num_turns,
      toolCalls,
      usage: toUsage(result),
    };
  }

  private async checkAuthentication(userId: string): Promise<ClaudeCliStatus> {
    const command = claudeCommand();
    const env = await claudeEnvironment(userId);

    return new Promise((resolve) => {
      let settled = false;
      let stdout = "";
      let child: ReturnType<typeof spawn>;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (value: ClaudeCliStatus) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(value);
      };

      try {
        child = spawn(command, ["auth", "status", "--json"], {
          env,
          stdio: ["ignore", "pipe", "ignore"],
        });
      } catch {
        finish({
          available: false,
          authenticated: false,
          message: "Claude Code CLI 를 실행할 수 없습니다.",
        });
        return;
      }

      const output = child.stdout;
      if (!output) {
        child.kill("SIGKILL");
        finish({
          available: true,
          authenticated: false,
          message: "Claude CLI 인증 상태 응답을 읽을 수 없습니다.",
        });
        return;
      }
      output.setEncoding("utf8");
      output.on("data", (chunk: string) => {
        stdout += chunk;
      });
      child.on("error", (error: NodeJS.ErrnoException) => {
        finish({
          available: error.code !== "ENOENT",
          authenticated: false,
          message:
            error.code === "ENOENT"
              ? "API 컨테이너에 Claude Code CLI 가 설치되어 있지 않습니다."
              : "Claude Code CLI 상태를 확인할 수 없습니다.",
        });
      });
      child.on("close", (code) => {
        finish(parseClaudeAuthStatus(stdout, code ?? -1));
      });

      timer = setTimeout(() => {
        child.kill("SIGKILL");
        finish({
          available: true,
          authenticated: false,
          message: "Claude CLI 인증 상태 확인 시간이 초과되었습니다.",
        });
      }, CLAUDE_AUTH_TIMEOUT_MS);
    });
  }
}

export function formatClaudeConversation(
  messages: LlmConversationMessage[],
): string {
  return [
    "Continue the conversation below. Each message is labeled with its speaker. Reply to the most recent User message.",
    ...messages.map(({ role, content }) => `${role === "user" ? "User" : "Assistant"}:\n${content}`),
  ].join("\n\n");
}

export function createClaudeSkillTool(
  skill: Skill,
  calls: SkillCallLog[],
  invoke: typeof invokeRestSkill = invokeRestSkill,
) {
  const parameters = skillToolParameters(skill);
  const properties = isRecord(parameters.properties) ? parameters.properties : {};
  const required = new Set(
    Array.isArray(parameters.required)
      ? parameters.required.filter((item): item is string => typeof item === "string")
      : [],
  );
  const inputSchema: Record<string, z.ZodType> = {};
  for (const [name, schema] of Object.entries(properties)) {
    const parsed = jsonSchemaToZod(schema);
    inputSchema[name] = required.has(name) ? parsed : parsed.optional();
  }

  const name = `skill_${skillToolName(skill)}`;
  const description = [
    skill.description || skill.name,
    skill.guidance ? `지침: ${skill.guidance}` : "",
    `입력 스키마: ${JSON.stringify(parameters)}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return tool(name, description, inputSchema, async (args) => {
    const invocationArgs = args as RestCallArgs;
    const invocation = await invoke(skill, invocationArgs);
    calls.push({
      id: randomUUID(),
      skillId: skill.id,
      name: skillToolName(skill),
      arguments: invocationArgs,
      ...invocation,
    });
    return {
      content: [{ type: "text", text: JSON.stringify(invocation) }],
      isError: !invocation.ok,
    };
  });
}

export function resolvedModelName(
  modelUsage: Record<string, { canonicalModel?: string }>,
): string | undefined {
  const names = [...new Set(
    Object.entries(modelUsage).map(([id, usage]) => usage.canonicalModel || id),
  )];
  return names.length ? names.join(", ") : undefined;
}

export function parseClaudeAuthStatus(stdout: string, exitCode: number): ClaudeCliStatus {
  if (exitCode !== 0) {
    return {
      available: true,
      authenticated: false,
      message: "API 컨테이너에서 Claude SSO 로그인이 필요합니다.",
    };
  }
  try {
    const auth = JSON.parse(stdout) as { loggedIn?: unknown; authMethod?: unknown };
    const authenticated =
      auth.loggedIn === true &&
      (auth.authMethod === "claude.ai" || auth.authMethod === "oauth_token");
    return {
      available: true,
      authenticated,
      message: authenticated
        ? "Claude CLI SSO 로그인됨"
        : "Claude CLI 가 SSO 인증되어 있지 않습니다. API 키 인증은 사용하지 않습니다.",
    };
  } catch {
    return {
      available: true,
      authenticated: false,
      message: "Claude CLI 인증 상태 응답을 읽을 수 없습니다.",
    };
  }
}

function jsonSchemaToZod(value: unknown): z.ZodType {
  if (!isRecord(value)) return z.unknown();

  const types = Array.isArray(value.type)
    ? value.type.filter((item): item is string => typeof item === "string")
    : typeof value.type === "string"
      ? [value.type]
      : [];
  let parsed: z.ZodType;

  if (types.includes("object")) {
    const properties = isRecord(value.properties) ? value.properties : {};
    const required = new Set(
      Array.isArray(value.required)
        ? value.required.filter((item): item is string => typeof item === "string")
        : [],
    );
    const shape: Record<string, z.ZodType> = {};
    for (const [name, property] of Object.entries(properties)) {
      const propertySchema = jsonSchemaToZod(property);
      shape[name] = required.has(name) ? propertySchema : propertySchema.optional();
    }
    let objectSchema = z.object(shape);
    if (value.additionalProperties === false) {
      objectSchema = objectSchema.strict();
    } else if (isRecord(value.additionalProperties)) {
      objectSchema = objectSchema.catchall(jsonSchemaToZod(value.additionalProperties));
    }
    parsed = objectSchema;
  } else if (types.includes("array")) {
    parsed = z.array(jsonSchemaToZod(value.items));
  } else {
    const variants: z.ZodType[] = [];
    if (types.includes("string")) variants.push(z.string());
    if (types.includes("integer")) variants.push(z.number().int());
    else if (types.includes("number")) variants.push(z.number());
    if (types.includes("boolean")) variants.push(z.boolean());
    if (types.includes("null")) variants.push(z.null());
    parsed =
      variants.length === 0
        ? z.unknown()
        : variants.length === 1
          ? variants[0]
          : z.union(variants as [z.ZodType, z.ZodType, ...z.ZodType[]]);
  }

  return typeof value.description === "string" ? parsed.describe(value.description) : parsed;
}

function toUsage(result: SDKResultSuccess): LlmRunResult["usage"] {
  const models = Object.values(result.modelUsage);
  if (models.length === 0) return null;
  const promptTokens = models.reduce((total, model) => total + model.inputTokens, 0);
  const completionTokens = models.reduce((total, model) => total + model.outputTokens, 0);
  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
  };
}

async function claudeEnvironment(userId: string): Promise<NodeJS.ProcessEnv> {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  const configDirectory = claudeConfigDirectory(userId);
  await mkdir(configDirectory, { recursive: true, mode: 0o700 });
  env.CLAUDE_CONFIG_DIR = configDirectory;
  return env;
}

export function claudeConfigDirectory(userId: string): string {
  const root = process.env.CLAUDE_USERS_CONFIG_ROOT
    ? resolve(process.env.CLAUDE_USERS_CONFIG_ROOT)
    : resolve(process.cwd(), ".data", "claude-users");
  const key = createHash("sha256").update(userId).digest("hex");
  return join(root, key);
}

function hashUserId(userId: string): string {
  return createHash("sha256").update(userId).digest("hex").slice(0, 12);
}

function redactClaudeOutput(value: string): string {
  return value
    .replace(/https:\/\/[^\s"'<>]+/g, "https://[redacted-auth-url]")
    .replace(/\b(?:code|token|secret)=?[^\s"']+/gi, "[redacted-credential]")
    .trim()
    .slice(0, 500);
}

export function claudeCommand(): string {
  if (process.env.CLAUDE_CLI_PATH) return process.env.CLAUDE_CLI_PATH;
  const localBin = resolve(process.cwd(), "apps", "api", "node_modules", ".bin", "claude");
  const directBin = resolve(process.cwd(), "node_modules", ".bin", "claude");
  if (existsSync(localBin)) return localBin;
  if (existsSync(directBin)) return directBin;
  return "claude";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
