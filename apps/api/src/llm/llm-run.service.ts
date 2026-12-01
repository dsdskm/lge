import { BadGatewayException, BadRequestException, Injectable } from "@nestjs/common";
import type { Skill } from "@workflow/shared";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { AzureOpenAIService, requireText, type AzureCompletionInput, type AzureCompletionOutput, type AzureSamplingOptions } from "./azure-openai.service.js";
import type { AzureModel } from "./llm.constants.js";
import { PortalService } from "../portal/portal.service.js";
import {
  invokeRestSkill,
  isCallableSkill,
  skillTools,
  skillToolName,
  type SkillInvocation,
} from "./skill-tools.js";

export const LLM_MAX_TOOL_ROUNDS = 5;
export const LLM_MAX_SKILLS = 20;

export interface LlmRunRequest {
  system?: string;
  user: string;
  model?: AzureModel;
  options?: AzureSamplingOptions;
  skillIds?: string[];
}

export interface SkillCallLog extends SkillInvocation {
  id: string;
  skillId: string | null;
  name: string;
  arguments: unknown;
}

export interface LlmRunResult {
  model: AzureModel;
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

/** 선택된 Skill 을 도구로 노출하고, 모델이 도구를 부르면 실행해서 결과를 되돌려 준다. */
export async function runWithSkills(request: LlmRunRequest, deps: LlmRunDeps): Promise<LlmRunResult> {
  const selected = resolveSkills(request.skillIds ?? [], deps.skills);
  const tools = skillTools(selected);
  const byName = new Map(selected.map((skill) => [skillToolName(skill), skill]));

  const messages: ChatCompletionMessageParam[] = [];
  if (request.system?.trim()) {
    messages.push({ role: "system", content: request.system.trim() });
  }
  messages.push({ role: "user", content: request.user });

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

function resolveSkills(ids: string[], all: Skill[]): Skill[] {
  if (ids.length > LLM_MAX_SKILLS) {
    throw new BadRequestException(`Skill 은 최대 ${LLM_MAX_SKILLS}개까지 선택할 수 있습니다.`);
  }
  return [...new Set(ids)].map((id) => {
    const skill = all.find((candidate) => candidate.id === id);
    if (!skill) throw new BadRequestException(`Skill 을 찾을 수 없습니다: ${id}`);
    if (skill.kind !== "rest") {
      throw new BadRequestException(`입출력 매핑 Skill 은 LLM 도구로 호출할 수 없습니다: ${skill.name}`);
    }
    if (!isCallableSkill(skill)) {
      throw new BadRequestException(`비활성 상태이거나 주소가 없는 Skill 입니다: ${skill.name}`);
    }
    return skill;
  });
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
    private readonly portal: PortalService,
  ) {}

  async run(request: LlmRunRequest): Promise<LlmRunResult> {
    const skills = await this.portal.listSkills();
    return runWithSkills(request, {
      complete: (input) => this.azure.complete(input),
      skills,
    });
  }
}
