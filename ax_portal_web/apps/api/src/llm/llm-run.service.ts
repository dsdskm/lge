import { BadGatewayException, BadRequestException, Injectable } from "@nestjs/common";
import type { AgentAttachment, AgentAvailability, AuthUser, Skill } from "@workflow/shared";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { AzureOpenAIService, requireText, type AzureCompletionInput, type AzureCompletionOutput, type AzureSamplingOptions } from "./azure-openai.service.js";
import {
  isClaudeCliModel,
  isAzureModel,
  LLM_MAX_TOOL_ROUNDS,
  type AzureModel,
  type LlmModel,
} from "./llm.constants.js";
import { ClaudeCliService } from "./claude-cli.service.js";
import {
  invokeRestSkill,
  resolveSkills,
  skillTools,
  skillToolName,
  type SkillInvocation,
} from "./skill-tools.js";
import { AccountService } from "../auth/account.service.js";

export interface LlmRunRequest {
  system?: string;
  user?: string;
  messages?: LlmConversationMessage[];
  model?: LlmModel;
  options?: AzureSamplingOptions;
  skillIds?: string[];
}

export interface LlmConversationMessage {
  role: "user" | "assistant";
  content: string;
}

const MAX_CONVERSATION_BYTES = 55_000;

export function normalizeConversation(request: LlmRunRequest): LlmConversationMessage[] {
  const messages = request.messages?.length
    ? request.messages
    : request.user
      ? [{ role: "user" as const, content: request.user }]
      : [];
  const lastMessage = messages.at(-1);
  if (!lastMessage || lastMessage.role !== "user" || !lastMessage.content.trim()) {
    throw new BadRequestException("대화의 마지막 메시지는 비어 있지 않은 User 메시지여야 합니다.");
  }
  if (Buffer.byteLength(JSON.stringify(messages), "utf8") > MAX_CONVERSATION_BYTES) {
    throw new BadRequestException("대화가 너무 깁니다. 새 대화를 시작해 주세요.");
  }
  return messages;
}

export interface SkillCallLog extends SkillInvocation {
  id: string;
  skillId: string | null;
  name: string;
  arguments: unknown;
}

export interface LlmRunResult {
  model: LlmModel;
  resolvedModel?: string;
  content: string;
  finishReason: string | null;
  rounds: number;
  toolCalls: SkillCallLog[];
  usage: { promptTokens: number; completionTokens: number; totalTokens: number } | null;
}

export interface LlmRunDeps {
  complete: (input: AzureCompletionInput) => Promise<AzureCompletionOutput>;
  skills: Skill[];
  fetchImpl?: typeof fetch;
}

function documentSkillContext(skills: Skill[]): string {
  return skills.map((skill) =>
    `--- SKILL: ${skill.name} ---\n${skill.guidance}\n${skill.markdown ?? ""}\n${attachmentContext(skill.attachments ?? [])}`,
  ).join("\n\n");
}

function attachmentContext(attachments: AgentAttachment[]): string {
  return attachments.map((item) =>
    `--- ${item.name} ---\n${Buffer.from(item.content, "base64").toString("utf8")}`,
  ).join("\n\n");
}

/** 선택된 Skill 을 도구로 노출하고, 모델이 도구를 부르면 실행해서 결과를 되돌려 준다. */
export async function runWithSkills(
  request: Omit<LlmRunRequest, "model"> & { model?: AzureModel },
  deps: LlmRunDeps,
): Promise<LlmRunResult> {
  const conversation = normalizeConversation(request);
  const selected = resolveSkills(request.skillIds ?? [], deps.skills);
  const tools = skillTools(selected);
  const byName = new Map(selected.map((skill) => [skillToolName(skill), skill]));

  const messages: ChatCompletionMessageParam[] = [];
  if (request.system?.trim()) {
    messages.push({ role: "system", content: request.system.trim() });
  }
  messages.push(...conversation);

  const toolCalls: SkillCallLog[] = [];
  const usage = { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
  let usageSeen = false;

  for (let round = 1; round <= LLM_MAX_TOOL_ROUNDS; round += 1) {
    const out = await deps.complete({
      model: request.model,
      messages,
      options: request.options,
      tools: tools.length ? tools : undefined,
    });
    if (out.usage) {
      usageSeen = true;
      usage.promptTokens += out.usage.promptTokens;
      usage.completionTokens += out.usage.completionTokens;
      usage.totalTokens += out.usage.totalTokens;
    }

    const calls = out.message.tool_calls ?? [];
    if (calls.length === 0) {
      return {
        model: out.model,
        content: requireText(out),
        finishReason: out.finishReason,
        rounds: round,
        toolCalls,
        usage: usageSeen ? usage : null,
      };
    }

    messages.push({ role: "assistant", content: out.message.content ?? null, tool_calls: calls });
    for (const call of calls) {
      if (call.type !== "function") {
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify({ ok: false, body: "지원하지 않는 도구 유형입니다." }) });
        continue;
      }
      const skill = byName.get(call.function.name);
      const parsed = parseArguments(call.function.arguments);
      let invocation: SkillInvocation;
      if (!skill) {
        invocation = { ok: false, status: null, body: "요청하지 않은 Skill 입니다.", request: null };
      } else if (!parsed.ok) {
        invocation = { ok: false, status: null, body: "도구 인자가 올바른 JSON 객체가 아닙니다.", request: null };
      } else {
        invocation = await invokeRestSkill(skill, parsed.value, deps.fetchImpl);
      }
      toolCalls.push({
        id: call.id,
        skillId: skill?.id ?? null,
        name: call.function.name,
        arguments: parsed.ok ? parsed.value : call.function.arguments,
        ...invocation,
      });
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(invocation),
      });
    }
  }

  throw new BadGatewayException(`Skill 호출이 ${LLM_MAX_TOOL_ROUNDS}회 안에 끝나지 않았습니다.`);
}

function parseArguments(raw: string): { ok: true; value: Record<string, unknown> } | { ok: false } {
  try {
    const value = raw.trim() === "" ? {} : JSON.parse(raw);
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return { ok: true, value: value as Record<string, unknown> };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

@Injectable()
export class LlmRunService {
  constructor(
    private readonly azure: AzureOpenAIService,
    private readonly claude: ClaudeCliService,
    private readonly accounts: AccountService,
  ) {}

  async runAgent(
    agent: Pick<AgentAvailability, "kind" | "model" | "options" | "systemPrompt" | "guidance" | "skillIds" | "attachments">,
    input: string | Record<string, unknown>,
    actor: AuthUser,
    skills: Skill[],
    extraInstructions = "",
  ): Promise<LlmRunResult> {
    if (agent.kind !== "prompt") {
      throw new BadRequestException("Only Prompt Agents can use the LLM runtime.");
    }
    let model: LlmModel | undefined;
    if (agent.model) {
      if (!isAzureModel(agent.model) && !isClaudeCliModel(agent.model)) {
        throw new BadRequestException(`지원하지 않는 Agent 모델입니다: ${agent.model}`);
      }
      model = agent.model;
    }
    const selected = [...new Set(agent.skillIds ?? [])].map((id) => {
      const skill = skills.find((item) => item.id === id && item.isActive);
      if (!skill) throw new BadRequestException(`연결된 Skill을 사용할 수 없습니다: ${id}`);
      if (skill.kind === "mapping") {
        throw new BadRequestException(`매핑 Skill은 Workflow 노드로 연결하세요: ${skill.name}`);
      }
      return skill;
    });
    return this.run({
      model,
      options: agent.options,
      system: [
        agent.systemPrompt,
        agent.guidance,
        extraInstructions,
        documentSkillContext(selected.filter((skill) => skill.kind === "document")),
        attachmentContext(agent.attachments ?? []),
      ].filter(Boolean).join("\n\n"),
      user: typeof input === "string" ? input : JSON.stringify(input),
      skillIds: selected.filter((skill) => skill.kind === "rest").map((skill) => skill.id),
    }, actor, skills);
  }

  async run(request: LlmRunRequest, actor: AuthUser, skills: Skill[]): Promise<LlmRunResult> {
    const messages = normalizeConversation(request);
    const normalizedRequest = { ...request, messages };
    const model = request.model;
    const resourceId = `${model ?? "default"}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
    try {
      if (model && isClaudeCliModel(model)) {
        if (Object.values(request.options ?? {}).some((value) => value !== undefined)) {
          throw new BadRequestException("Claude CLI 에서는 Azure sampling 옵션을 사용할 수 없습니다.");
        }
        const result = await this.claude.run(normalizedRequest, skills, actor.id);
        await this.accounts.audit(actor, "llm-run", resourceId, "run", {
          status: "succeeded",
          model,
          request: normalizedRequest,
          result,
        });
        return result;
      }
      const result = await runWithSkills({ ...normalizedRequest, model }, {
        complete: (input) => this.azure.complete(input),
        skills,
      });
      await this.accounts.audit(actor, "llm-run", resourceId, "run", {
        status: "succeeded",
        model: result.model,
        request: normalizedRequest,
        result,
      });
      return result;
    } catch (error) {
      await this.accounts.audit(actor, "llm-run", resourceId, "run", {
        status: "failed",
        model: model ?? null,
        request: normalizedRequest,
        skillIds: request.skillIds ?? [],
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
}
