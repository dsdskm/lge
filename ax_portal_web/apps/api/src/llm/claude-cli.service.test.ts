import assert from "node:assert/strict";
import test from "node:test";
import type { Skill } from "@workflow/shared";
import type { SkillCallLog } from "./llm-run.service.js";
import type { SkillInvocation } from "./skill-tools.js";
import {
  createClaudeSkillTool,
  claudeCommand,
  claudeConfigDirectory,
  formatClaudeConversation,
  parseClaudeAuthStatus,
  resolvedModelName,
} from "./claude-cli.service.js";

const skill: Skill = {
  id: "weather-skill",
  name: "Weather lookup",
  description: "Get the weather for a city.",
  guidance: "",
  kind: "rest",
  baseUrl: "https://example.com",
  executionPath: "/weather/{city}",
  httpMethod: "GET",
  restConfig: {
    headers: {},
    queryParams: {},
    bodyType: "none",
    bodyTemplate: "",
    timeoutMs: 1000,
  },
  inputSchema: {},
  outputSchema: {},
  mapping: [],
  isActive: true,
};

test("Claude auth status accepts SSO sessions but rejects API-key authentication", () => {
  assert.equal(
    parseClaudeAuthStatus('{"loggedIn":true,"authMethod":"claude.ai"}', 0).authenticated,
    true,
  );
  assert.equal(
    parseClaudeAuthStatus('{"loggedIn":true,"authMethod":"api_key"}', 0).authenticated,
    false,
  );
  assert.equal(parseClaudeAuthStatus("", 1).authenticated, false);
});

test("Claude results report the model resolved by the CLI", () => {
  assert.equal(
    resolvedModelName({
      opus: { canonicalModel: "claude-opus-5-5" },
      sonnet: { canonicalModel: "claude-sonnet-5-5" },
    }),
    "claude-opus-5-5, claude-sonnet-5-5",
  );
  assert.equal(resolvedModelName({ haiku: {} }), "haiku");
});

test("Claude prompts preserve speaker labels for multi-turn conversations", () => {
  assert.equal(
    formatClaudeConversation([
      { role: "user", content: "안녕" },
      { role: "assistant", content: "무엇을 도와드릴까요?" },
      { role: "user", content: "앞선 내용을 요약해줘" },
    ]),
    [
      "Continue the conversation below. Each message is labeled with its speaker. Reply to the most recent User message.",
      "User:\n안녕",
      "Assistant:\n무엇을 도와드릴까요?",
      "User:\n앞선 내용을 요약해줘",
    ].join("\n\n"),
  );
});

test("Claude config directories are isolated per portal user", () => {
  const previous = process.env.CLAUDE_USERS_CONFIG_ROOT;
  delete process.env.CLAUDE_USERS_CONFIG_ROOT;
  assert.notEqual(claudeConfigDirectory("alice"), claudeConfigDirectory("bob"));
  assert.equal(claudeConfigDirectory("alice"), claudeConfigDirectory("alice"));
  assert.doesNotMatch(claudeConfigDirectory("../../alice"), /\\.\\.\\./);
  assert.match(claudeConfigDirectory("alice"), /\.data\/claude-users\//);
  if (previous === undefined) delete process.env.CLAUDE_USERS_CONFIG_ROOT;
  else process.env.CLAUDE_USERS_CONFIG_ROOT = previous;
});

test("Claude command resolves the API package binary in local development", () => {
  const command = claudeCommand();
  assert.ok(command === "claude" || command.endsWith("apps/api/node_modules/.bin/claude"));
});

test("Claude REST Skill tools execute and record the invocation", async () => {
  const calls: SkillCallLog[] = [];
  let capturedPath: Record<string, unknown> | undefined;
  const invocation: SkillInvocation = {
    ok: true,
    status: 200,
    body: { temperature: 18 },
    request: { method: "GET", url: "https://example.com/weather/Seoul" },
  };
  const skillTool = createClaudeSkillTool(skill, calls, async (_skill, args) => {
    capturedPath = args.path;
    return invocation;
  });

  const result = await skillTool.handler({ path: { city: "Seoul" } }, {});
  assert.deepEqual(capturedPath, { city: "Seoul" });
  assert.equal(result.isError, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].skillId, skill.id);
  assert.equal(calls[0].ok, true);
});
