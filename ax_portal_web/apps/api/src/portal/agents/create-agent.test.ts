import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { ConfigService } from "@nestjs/config";
import { AccountService } from "../../auth/account.service.js";
import { testAccount } from "../../auth/test-account.js";
import { DatabaseService } from "../../database/database.service.js";
import { CreateAgentDto } from "./create-agent.dto.js";
import { PortalService } from "../core/portal.service.js";
import { AzureOpenAIService } from "../../llm/azure-openai.service.js";
import { ClaudeCliService } from "../../llm/claude-cli.service.js";
import { LlmRunService } from "../../llm/llm-run.service.js";

test("Agent creation accepts a name without a stage ID", async () => {
  const dto = plainToInstance(CreateAgentDto, {
    kind: "prompt",
    name: "Named Agent",
    description: "",
    systemPrompt: "Follow the selected skills.",
    options: { temperature: 0.4, topP: 0.9, maxCompletionTokens: 8192 },
  });
  assert.deepEqual(await validate(dto), []);
});

test("Agent creation generates unique IDs and preserves selected Skills and files", async (t) => {
  const config = new ConfigService();
  const database = new DatabaseService(config);
  const accounts = new AccountService(database);
  const portal = new PortalService(database, config, accounts,
    new LlmRunService(new AzureOpenAIService(config), new ClaudeCliService(), accounts));
  t.mock.method(portal, "listSkills", async () => [{
    id: "registered-skill", name: "Registered", kind: "document", isActive: true, visibility: "public",
  }]);
  t.mock.method(database, "query", async (_sql: string, values: unknown[]) => ({
    rows: [{
      id: values[0],
      stageId: values[1],
      name: values[2],
      kind: "prompt",
      httpMethod: values[10],
      restConfig: JSON.parse(String(values[11])),
      options: JSON.parse(String(values[13])),
      skillIds: JSON.parse(String(values[15])),
      attachments: JSON.parse(String(values[16])),
    }],
  }));
  t.mock.method(accounts, "audit", async () => undefined);
  const input = {
    kind: "prompt" as const,
    name: "Named Agent",
    description: "",
    systemPrompt: "Follow the selected skills.",
    options: { temperature: 0.4, topP: 0.9, maxCompletionTokens: 8192 },
    skillIds: ["registered-skill"],
    attachments: [{
      name: "SKILL.md",
      mimeType: "text/markdown",
      size: 4,
      content: Buffer.from("test").toString("base64"),
    }],
  };
  try {
    const first = await portal.createAgent(input, testAccount);
    const second = await portal.createAgent(input, testAccount);
    assert.match(first.id, /^custom-[0-9a-f-]{36}$/);
    assert.notEqual(first.id, second.id);
    assert.equal(first.stageId, first.id);
    assert.equal(first.name, input.name);
    assert.deepEqual(first.options, input.options);
    assert.deepEqual(first.skillIds, input.skillIds);
    assert.deepEqual(first.attachments, input.attachments);
    const legacy = await portal.createAgent({ ...input, stageId: "planning" }, testAccount);
    assert.equal(legacy.stageId, "planning");
  } finally {
    await database.end();
  }
});
