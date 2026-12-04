import { BadRequestException } from "@nestjs/common";
import type { Skill, SkillBodyType } from "@workflow/shared";
import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { pathParamNames } from "../portal/skills/skill-rest-config.js";
import { LLM_MAX_SKILLS } from "./llm.constants.js";

export const SKILL_RESULT_MAX_CHARS = 20_000;

/** REST 호출 인자. 헤더와 기본 쿼리/본문은 Skill 설정에서 온다. */
export interface RestCallArgs {
  path?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
}

export interface SkillInvocation {
  ok: boolean;
  status: number | null;
  body: unknown;
  /** 실제 요청 메서드와 URL (쿼리 제외: 기본 쿼리에 민감한 값이 있을 수 있다) */
  request: { method: string; url: string } | null;
}

export function resolveSkills(ids: string[], all: Skill[]): Skill[] {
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

/** LLM 도구 이름. OpenAI 규칙(영문·숫자·_·-, 최대 64자)에 맞춘다. */
export function skillToolName(skill: Pick<Skill, "id">): string {
  return skill.id.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
}

/** REST Skill 만 호출할 수 있다. 입출력 매핑 Skill 은 Workflow 안에서만 동작한다. */
export function isCallableSkill(skill: Skill): boolean {
  return skill.kind === "rest" && skill.isActive && !!skill.baseUrl && !!skill.executionPath;
}

export function skillToolParameters(skill: Skill): Record<string, unknown> {
  const names = pathParamNames(skill.executionPath ?? "");
  const properties: Record<string, unknown> = {};
  if (names.length > 0) {
    properties.path = {
      type: "object",
      description: "경로 파라미터",
      properties: Object.fromEntries(names.map((name) => [name, { type: "string" }])),
      required: names,
      additionalProperties: false,
    };
  }
  properties.query = {
    type: "object",
    description: "쿼리 파라미터 (선택)",
    additionalProperties: { type: ["string", "number", "boolean"] },
  };
  if (skill.httpMethod !== "GET" && skill.restConfig.bodyType !== "none") {
    properties.body = Object.keys(skill.inputSchema).length
      ? skill.inputSchema
      : { description: "요청 본문 (선택)" };
  }
  return { type: "object", properties, additionalProperties: false };
}

export function skillTools(skills: Skill[]): ChatCompletionTool[] {
  return skills.filter(isCallableSkill).map((skill) => ({
    type: "function" as const,
    function: {
      name: skillToolName(skill),
      description: [skill.description || skill.name, skill.guidance ? `지침: ${skill.guidance}` : ""]
        .filter(Boolean)
        .join("\n\n"),
      parameters: skillToolParameters(skill),
    },
  }));
}

/** REST Skill 을 호출한다. Skill 설정(헤더, 기본 쿼리, 본문 형식, 타임아웃)을 적용하고 인자로 덮어쓴다. */
export async function invokeRestSkill(
  skill: Skill,
  args: RestCallArgs,
  fetchImpl: typeof fetch = fetch,
): Promise<SkillInvocation> {
  if (!isCallableSkill(skill)) {
    return failure(`호출할 수 없는 Skill 입니다: ${skill.name}`);
  }
  const config = skill.restConfig;
  const method = skill.httpMethod;

  let path = skill.executionPath!;
  const pathArgs = args.path ?? {};
  for (const name of pathParamNames(path)) {
    const value = pathArgs[name];
    if (value === undefined || value === null || value === "") {
      return failure(`경로 파라미터가 없습니다: ${name}`);
    }
    path = path.split(`{${name}}`).join(encodeURIComponent(String(value)));
  }

  const url = new URL(skill.baseUrl!.replace(/\/$/, "") + path);
  for (const [key, value] of Object.entries(config.queryParams)) {
    url.searchParams.set(key, value);
  }
  for (const [key, value] of Object.entries(args.query ?? {})) {
    if (value === undefined || value === null) continue;
    url.searchParams.set(key, typeof value === "string" ? value : JSON.stringify(value));
  }

  const headers: Record<string, string> = {
    Accept: "application/json, text/plain;q=0.9, */*;q=0.8",
    ...config.headers,
  };

  let body: string | undefined;
  if (method !== "GET" && config.bodyType !== "none") {
    const source = hasValue(args.body)
      ? args.body
      : config.bodyTemplate.trim()
        ? config.bodyTemplate
        : undefined;
    if (source !== undefined) {
      const encoded = encodeBody(config.bodyType, source);
      body = encoded.text;
      headers["Content-Type"] = encoded.contentType;
    }
  }

  const request = { method, url: `${url.origin}${url.pathname}` };
  try {
    const response = await fetchImpl(url, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(config.timeoutMs),
    });
    const text = (await response.text()).slice(0, SKILL_RESULT_MAX_CHARS);
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // JSON 이 아니면 원문 텍스트를 그대로 돌려준다.
    }
    return { ok: response.ok, status: response.status, body: parsed, request };
  } catch (error) {
    return { ok: false, status: null, body: (error as Error).message, request };
  }
}

function failure(message: string): SkillInvocation {
  return { ok: false, status: null, body: message, request: null };
}

function hasValue(value: unknown): boolean {
  return value !== undefined && value !== null && value !== "";
}

function encodeBody(
  bodyType: SkillBodyType,
  source: unknown,
): { text: string; contentType: string } {
  if (bodyType === "form") {
    if (typeof source === "string") {
      return { text: source, contentType: "application/x-www-form-urlencoded" };
    }
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries((source ?? {}) as Record<string, unknown>)) {
      params.set(key, typeof value === "string" ? value : JSON.stringify(value));
    }
    return { text: params.toString(), contentType: "application/x-www-form-urlencoded" };
  }
  const text = typeof source === "string" ? source : JSON.stringify(source);
  return {
    text,
    contentType: bodyType === "json" ? "application/json" : "text/plain; charset=utf-8",
  };
}
