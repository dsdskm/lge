import type { AgentInput, SkillRestConfig } from "@workflow/shared";
import { DEFAULT_REST_CONFIG, pathParamNames, readRestConfig } from "../skills/skill-rest-config.js";

export const DEFAULT_AGENT_REST_CONFIG: SkillRestConfig = {
  ...DEFAULT_REST_CONFIG,
  bodyType: "json",
};

type RestAgent = Pick<
  AgentInput,
  "baseUrl" | "executionPath" | "httpMethod" | "restConfig"
>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function encodeBody(
  type: SkillRestConfig["bodyType"],
  source: unknown,
): { body: string; contentType: string } | null {
  if (type === "none") return null;
  if (type === "json") {
    return {
      body: typeof source === "string" ? source : JSON.stringify(source),
      contentType: "application/json",
    };
  }
  if (type === "form") {
    const params = new URLSearchParams();
    if (isRecord(source)) {
      for (const [key, value] of Object.entries(source)) {
        if (value !== undefined && value !== null) {
          params.set(key, typeof value === "string" ? value : JSON.stringify(value));
        }
      }
    }
    return {
      body: params.toString(),
      contentType: "application/x-www-form-urlencoded",
    };
  }
  return {
    body: typeof source === "string" ? source : JSON.stringify(source),
    contentType: "text/plain;charset=utf-8",
  };
}

function buildAgentRequest(agent: RestAgent, input: Record<string, unknown>) {
  const config = readRestConfig(
    agent.restConfig && Object.keys(agent.restConfig).length > 0
      ? agent.restConfig
      : DEFAULT_AGENT_REST_CONFIG,
  );
  const method = agent.httpMethod ?? "POST";
  let path = agent.executionPath ?? "";
  for (const name of pathParamNames(path)) {
    const value = input[name] ?? (isRecord(input.path) ? input.path[name] : undefined);
    if (value === undefined || value === null || value === "") {
      throw new Error(`Agent 경로 파라미터가 없습니다: ${name}`);
    }
    path = path.split(`{${name}}`).join(encodeURIComponent(String(value)));
  }

  const url = new URL(`${(agent.baseUrl ?? "").replace(/\/$/, "")}${path}`);
  for (const [key, value] of Object.entries(config.queryParams)) {
    url.searchParams.set(key, value);
  }

  const headers: Record<string, string> = {
    Accept: "application/json, text/plain;q=0.9, */*;q=0.8",
    ...config.headers,
  };
  const encoded = method === "GET"
    ? null
    : encodeBody(config.bodyType, config.bodyTemplate.trim() || input);
  if (encoded) headers["Content-Type"] = encoded.contentType;

  return {
    url,
    init: {
      method,
      headers,
      body: encoded?.body,
      signal: AbortSignal.timeout(config.timeoutMs),
    } satisfies RequestInit,
  };
}

export async function callRestAgent(
  agent: RestAgent,
  input: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const request = buildAgentRequest(agent, input);
  let response: Response;
  try {
    response = await fetch(request.url, request.init);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Connection failed.";
    throw new Error(`Could not call agent at ${request.url.toString()}: ${reason}`);
  }

  const bodyText = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    throw new Error(`Agent at ${request.url.toString()} returned invalid JSON (HTTP ${response.status}).`);
  }
  if (!response.ok) {
    const detail =
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
        ? body.error
        : `HTTP ${response.status}`;
    throw new Error(`Agent at ${request.url.toString()} failed: ${detail}`);
  }
  if (!isRecord(body)) {
    throw new Error(`Agent at ${request.url.toString()} returned an invalid response object.`);
  }
  return body;
}
