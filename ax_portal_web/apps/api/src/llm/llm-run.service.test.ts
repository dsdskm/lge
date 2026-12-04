import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Skill } from "@workflow/shared";
import { LlmRunService, normalizeConversation, runWithSkills } from "./llm-run.service.js";
import { AzureOpenAIService, type AzureCompletionInput } from "./azure-openai.service.js";
import { ClaudeCliService } from "./claude-cli.service.js";
import { AccountService } from "../auth/account.service.js";
import { testAccount } from "../auth/test-account.js";
import { DatabaseService } from "../database/database.service.js";
import { DEFAULT_REST_CONFIG } from "../portal/skills/skill-rest-config.js";

test("conversation normalization preserves previous turns and accepts legacy single prompts", () => {
  const messages = [
    { role: "user" as const, content: "첫 질문" },
    { role: "assistant" as const, content: "첫 답변" },
    { role: "user" as const, content: "후속 질문" },
  ];

  assert.deepEqual(normalizeConversation({ messages }), messages);
  assert.deepEqual(normalizeConversation({ user: "단일 요청" }), [
    { role: "user", content: "단일 요청" },
  ]);
});

test("conversation normalization rejects invalid final turns and oversized history", () => {
  assert.throws(
    () => normalizeConversation({ messages: [{ role: "assistant", content: "응답만 존재" }] }),
    BadRequestException,
  );
  assert.throws(
    () => normalizeConversation({
      messages: [
        { role: "user", content: "질문".repeat(15000) },
      ],
    }),
    BadRequestException,
  );
});

test("Azure requests receive the system prompt and complete ordered chat history", async () => {
  const history = [
    { role: "user" as const, content: "첫 질문" },
    { role: "assistant" as const, content: "첫 답변" },
    { role: "user" as const, content: "후속 질문" },
  ];
  const sentinel = new Error("stop after capturing request");
  let capturedMessages: unknown;

  await assert.rejects(
    runWithSkills(
      { system: "한국어로 답변", messages: history, model: "gpt-5" },
      {
        skills: [],
        complete: async ({ messages }) => {
          capturedMessages = messages;
          throw sentinel;
        },
      },
    ),
    (error) => error === sentinel,
  );
  assert.deepEqual(capturedMessages, [
    { role: "system", content: "한국어로 답변" },
    ...history,
  ]);
});

test("Prompt Agent execution combines document Skills, attachments and node instructions", async (t) => {
  const config = new ConfigService();
  const database = new DatabaseService(config);
  t.after(() => database.end());
  const accounts = new AccountService(database);
  t.mock.method(accounts, "audit", async () => undefined);
  const azure = new AzureOpenAIService(config);
  let captured: AzureCompletionInput | undefined;
  t.mock.method(azure, "complete", async (input: AzureCompletionInput) => {
    captured = input;
    return {
      model: "gpt-5", message: { role: "assistant", content: "done", refusal: null },
      finishReason: "stop", usage: null,
    };
  });
  const runner = new LlmRunService(azure, new ClaudeCliService(), accounts);
  const document: Skill = {
    id: "document", name: "Document", description: "", guidance: "document guidance", kind: "document",
    baseUrl: null, executionPath: null, httpMethod: "GET", restConfig: DEFAULT_REST_CONFIG,
    inputSchema: {}, outputSchema: {}, mapping: [], isActive: true, markdown: "document instructions",
    attachments: [{ name: "guide.txt", mimeType: "text/plain", size: 5, content: Buffer.from("guide").toString("base64") }],
  };
  const rest: Skill = {
    ...document, id: "api", name: "API", kind: "rest",
    baseUrl: "https://example.com", executionPath: "/run",
  };
  const result = await runner.runAgent({
    kind: "prompt", model: "gpt-5", systemPrompt: "agent instructions", guidance: "agent guidance",
    options: { temperature: 0.4, topP: 0.9, maxCompletionTokens: 8192 },
    skillIds: ["document", "api"],
    attachments: [{ name: "local.txt", mimeType: "text/plain", size: 5, content: Buffer.from("local").toString("base64") }],
  }, { message: "workflow input" }, testAccount, [document, rest], "node instructions");
  assert.equal(result.content, "done");
  assert.ok(captured);
  assert.deepEqual(captured.options, { temperature: 0.4, topP: 0.9, maxCompletionTokens: 8192 });
  const system = captured.messages[0]?.content;
  assert.equal(typeof system, "string");
  for (const text of ["agent instructions", "agent guidance", "node instructions", "document guidance", "document instructions"]) {
    assert.ok(String(system).includes(text), text);
  }
  assert.match(String(system), /--- guide.txt ---\nguide/);
  assert.match(String(system), /--- local.txt ---\nlocal/);
  assert.equal(captured.messages[1]?.content, JSON.stringify({ message: "workflow input" }));
  assert.equal(captured.tools?.length, 1);
  const agent = { kind: "prompt" as const, guidance: "", skillIds: ["missing"] };
  await assert.rejects(runner.runAgent(agent, "input", testAccount, []), /Skill/);
  await assert.rejects(runner.runAgent({ ...agent, model: "unknown", skillIds: [] }, "input", testAccount, []), /모델/);
  await assert.rejects(runner.runAgent({ ...agent, skillIds: [document.id] }, "input", testAccount, [
    { ...document, kind: "mapping" },
  ]), /매핑 Skill/);
});
