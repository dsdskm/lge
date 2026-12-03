import { BadGatewayException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import {
  createSdkMcpServer,
  query,
  tool,
  type SDKResultMessage,
  type SDKResultSuccess,
} from "@anthropic-ai/claude-agent-sdk";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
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

export interface ClaudeCliStatus {
  available: boolean;
  authenticated: boolean;
  message: string;
}

@Injectable()
export class ClaudeCliService {
  private statusCache: { value: ClaudeCliStatus; expiresAt: number } | null = null;

  async status(): Promise<ClaudeCliStatus> {
    if (this.statusCache && this.statusCache.expiresAt > Date.now()) {
      return this.statusCache.value;
    }

    const value = await this.checkAuthentication();
    this.statusCache = { value, expiresAt: Date.now() + CLAUDE_STATUS_CACHE_MS };
    return value;
  }

  async run(request: LlmRunRequest, allSkills: Skill[]): Promise<LlmRunResult> {
    const status = await this.status();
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
    const env = claudeEnvironment();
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

  private checkAuthentication(): Promise<ClaudeCliStatus> {
    const command = process.env.CLAUDE_CLI_PATH || "claude";
    const env = claudeEnvironment();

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

function claudeEnvironment(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  return env;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
