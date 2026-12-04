import { BadRequestException } from "@nestjs/common";
import type { SkillBodyType, SkillHttpMethod, SkillRestConfig } from "@workflow/shared";

export const SKILL_BODY_TYPES: SkillBodyType[] = ["none", "json", "form", "text"];
export const SKILL_TIMEOUT_MIN_MS = 1000;
export const SKILL_TIMEOUT_MAX_MS = 60000;
export const SKILL_TIMEOUT_DEFAULT_MS = 15000;
export const SKILL_GUIDANCE_MAX = 4000;
export const SKILL_HTTP_METHODS: SkillHttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];
/** 실행 경로. 경로 파라미터는 {name} 형식으로 쓴다. */
export const EXECUTION_PATH_PATTERN = /^\/(?:(?:[A-Za-z0-9._~-]|\{[A-Za-z_][A-Za-z0-9_]{0,63}\})+\/?)*$/;

/** 실행 경로의 {name} 파라미터 이름 목록 */
export function pathParamNames(executionPath: string): string[] {
  return [...executionPath.matchAll(/\{([A-Za-z_][A-Za-z0-9_]{0,63})\}/g)].map((match) => match[1]!);
}

const MAX_ENTRIES = 30;
const FORBIDDEN_HEADERS = ["host", "content-length", "transfer-encoding", "connection", "content-type"];
const HEADER_NAME = /^[A-Za-z0-9-]{1,80}$/;
const QUERY_KEY = /^[A-Za-z0-9_.\-[\]]{1,80}$/;

export const DEFAULT_REST_CONFIG: SkillRestConfig = {
  headers: {},
  queryParams: {},
  bodyType: "none",
  bodyTemplate: "",
  timeoutMs: SKILL_TIMEOUT_DEFAULT_MS,
};

/** 저장된 값을 읽을 때 사용한다. 잘못된 값은 기본값으로 대체한다. */
export function readRestConfig(value: unknown): SkillRestConfig {
  const raw = isRecord(value) ? value : {};
  const bodyType = SKILL_BODY_TYPES.includes(raw.bodyType as SkillBodyType)
    ? (raw.bodyType as SkillBodyType)
    : DEFAULT_REST_CONFIG.bodyType;
  const timeoutMs = Number(raw.timeoutMs);
  return {
    headers: stringRecord(raw.headers),
    queryParams: stringRecord(raw.queryParams),
    bodyType,
    bodyTemplate: typeof raw.bodyTemplate === "string" ? raw.bodyTemplate : "",
    timeoutMs: Number.isFinite(timeoutMs) ? clamp(timeoutMs) : DEFAULT_REST_CONFIG.timeoutMs,
  };
}

/** 입력을 검증해서 저장 가능한 형태로 만든다. 잘못되면 400 을 던진다. */
export function normalizeRestConfig(value: unknown): SkillRestConfig {
  const raw = value === undefined || value === null ? {} : value;
  if (!isRecord(raw)) {
    throw new BadRequestException("REST 설정 형식이 올바르지 않습니다.");
  }

  const headers = normalizeEntries(raw.headers, "헤더", (key) => {
    if (!HEADER_NAME.test(key)) return "헤더 이름이 올바르지 않습니다.";
    if (FORBIDDEN_HEADERS.includes(key.toLowerCase())) return `${key} 헤더는 직접 지정할 수 없습니다.`;
    return null;
  });
  const queryParams = normalizeEntries(raw.queryParams, "쿼리 파라미터", (key) =>
    QUERY_KEY.test(key) ? null : "쿼리 파라미터 이름이 올바르지 않습니다.",
  );

  const bodyType = raw.bodyType ?? DEFAULT_REST_CONFIG.bodyType;
  if (!SKILL_BODY_TYPES.includes(bodyType as SkillBodyType)) {
    throw new BadRequestException("본문 형식은 none, json, form, text 중 하나여야 합니다.");
  }

  const bodyTemplate = typeof raw.bodyTemplate === "string" ? raw.bodyTemplate : "";
  if (bodyTemplate.length > 10000) {
    throw new BadRequestException("본문 템플릿은 10000자 이하여야 합니다.");
  }
  if (bodyType === "json" && bodyTemplate.trim()) {
    try {
      JSON.parse(bodyTemplate);
    } catch {
      throw new BadRequestException("JSON 본문 템플릿이 올바른 JSON 이 아닙니다.");
    }
  }

  const timeoutRaw = raw.timeoutMs ?? DEFAULT_REST_CONFIG.timeoutMs;
  const timeoutMs = Number(timeoutRaw);
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < SKILL_TIMEOUT_MIN_MS ||
    timeoutMs > SKILL_TIMEOUT_MAX_MS
  ) {
    throw new BadRequestException(
      `타임아웃은 ${SKILL_TIMEOUT_MIN_MS}~${SKILL_TIMEOUT_MAX_MS}ms 사이의 정수여야 합니다.`,
    );
  }

  return {
    headers,
    queryParams,
    bodyType: bodyType as SkillBodyType,
    bodyTemplate,
    timeoutMs,
  };
}

export function normalizeGuidance(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" || value.length > SKILL_GUIDANCE_MAX) {
    throw new BadRequestException(`지침은 ${SKILL_GUIDANCE_MAX}자 이하의 문자열이어야 합니다.`);
  }
  return value.trim();
}

function normalizeEntries(
  value: unknown,
  label: string,
  checkKey: (key: string) => string | null,
): Record<string, string> {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) {
    throw new BadRequestException(`${label} 은(는) 키-값 객체여야 합니다.`);
  }
  const entries = Object.entries(value);
  if (entries.length > MAX_ENTRIES) {
    throw new BadRequestException(`${label} 은(는) ${MAX_ENTRIES}개까지 입력할 수 있습니다.`);
  }
  const result: Record<string, string> = {};
  for (const [key, item] of entries) {
    const problem = checkKey(key);
    if (problem) throw new BadRequestException(problem);
    if (typeof item !== "string" && typeof item !== "number" && typeof item !== "boolean") {
      throw new BadRequestException(`${label} 값은 문자열이어야 합니다: ${key}`);
    }
    const text = String(item);
    if (text.length > 1000 || /[\r\n]/.test(text)) {
      throw new BadRequestException(`${label} 값이 너무 길거나 줄바꿈을 포함합니다: ${key}`);
    }
    result[key] = text;
  }
  return result;
}

function stringRecord(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string") result[key] = item;
  }
  return result;
}

function clamp(value: number): number {
  return Math.min(SKILL_TIMEOUT_MAX_MS, Math.max(SKILL_TIMEOUT_MIN_MS, Math.round(value)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
