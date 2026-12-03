import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException } from "@nestjs/common";
import { normalizeConversation, runWithSkills } from "./llm-run.service.js";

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
