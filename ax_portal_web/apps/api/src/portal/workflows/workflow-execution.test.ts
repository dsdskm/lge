import "reflect-metadata";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { ConfigService } from "@nestjs/config";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { legacyWorkflowDefinition, workflowAgents } from "@workflow/shared";
import type { AgentInput, PrototypeRunInput, ResourceVisibility, Skill, WorkflowDefinition } from "@workflow/shared";
import { AccountService } from "../../auth/account.service.js";
import { testAccount } from "../../auth/test-account.js";
import { DatabaseService } from "../../database/database.service.js";
import { AzureOpenAIService } from "../../llm/azure-openai.service.js";
import { ClaudeCliService } from "../../llm/claude-cli.service.js";
import { LlmRunService } from "../../llm/llm-run.service.js";
import { RunWorkflowDto } from "./run-workflow.dto.js";
import { PortalService } from "../core/portal.service.js";
import { DEFAULT_REST_CONFIG } from "../skills/skill-rest-config.js";

type TestAgent = AgentInput & {
  id: string;
  isBuiltin: boolean;
  visibility: ResourceVisibility;
  createdById: string;
  updatedById: string;
};

const promptAgent: TestAgent = {
  id: "prompt-agent", stageId: "custom", name: "Prompt", description: "", guidance: "",
  kind: "prompt", systemPrompt: "Answer the request", model: "gpt-5",
  baseUrl: "", executionPath: "", isBuiltin: false,
  visibility: "private", createdById: "test", updatedById: "test", skillIds: [],
};

const robotInput: PrototypeRunInput = {
  requirements: {
    robotName: "Rover", designBrief: "", dimensions: {
      baseLength: 0.42, baseWidth: 0.32, bodyHeight: 0.14,
      wheelRadius: 0.075, wheelWidth: 0.035, wheelTrack: 0.28, chassisMass: 8,
    },
  },
  scenario: { durationSec: 8, linearVelocity: 0.25, angularVelocity: 0.1, timeStep: 0.1, obstacles: [] },
};

function skill(kind: Skill["kind"]): Skill {
  return {
    id: `${kind}-skill`, name: kind, description: "", guidance: "", kind,
    baseUrl: "https://example.com", executionPath: "/items/{itemId}", httpMethod: "POST",
    restConfig: {
      ...DEFAULT_REST_CONFIG, bodyType: "json",
      headers: { "X-Test": "configured" }, queryParams: { fixed: "value" },
    },
    inputSchema: {}, outputSchema: {}, mapping: [], isActive: true,
    markdown: "document instructions", visibility: "private", createdById: "test",
  };
}

function setup(
  t: TestContext,
  definition: WorkflowDefinition,
  skills: Skill[] = [],
  agents: TestAgent[] = [promptAgent],
) {
  const config = new ConfigService();
  const database = new DatabaseService(config);
  t.after(() => database.end());
  const accounts = new AccountService(database);
  t.mock.method(accounts, "audit", async () => undefined);
  const llm = new LlmRunService(new AzureOpenAIService(config), new ClaudeCliService(), accounts);
  const portal = new PortalService(database, config, accounts, llm);
  const workflow = {
    id: "00000000-0000-4000-8000-000000000001", name: "Workflow", description: "",
    version: 1, definition, visibility: "private", createdById: "test",
    status: "draft", createdAt: new Date(), updatedAt: new Date(),
  };
  let run: Record<string, unknown> = {};
  const steps: Array<Record<string, unknown>> = [];
  const queries: string[] = [];
  t.mock.method(database, "query", async (sql: string, values: unknown[] = []) => {
    queries.push(sql);
    if (sql.includes("FROM workflow_run_steps")) return { rows: steps };
    if (sql.includes("FROM workflow_runs")) return { rows: [run] };
    if (sql.includes("FROM workflows")) return { rows: [workflow] };
    if (sql.includes("FROM agent_catalog")) {
      const selected = sql.includes("skill_ids @>")
        ? agents.filter((agent) => agent.skillIds?.includes(JSON.parse(String(values[0]))[0])
          && (!values[1] || agent.visibility === "public"))
        : agents;
      return { rows: selected };
    }
    if (sql.includes("FROM skill_catalog")) return { rows: skills };
    if (sql.includes("FROM agent_settings")) return { rows: [] };
    if (sql.includes("INSERT INTO workflow_runs")) {
      run = {
        id: values[0], workflowId: workflow.id, workflowVersion: 1, status: "running",
        input: JSON.parse(String(values[3])), startedAt: new Date(), finishedAt: null, errorSummary: null,
      };
      return { rows: [] };
    }
    if (sql.includes("INSERT INTO workflow_run_steps")) {
      const succeeded = sql.includes("'succeeded'");
      steps.push({
        id: values[0], sequence: values[2], agent: values[3],
        status: succeeded ? "succeeded" : "failed", input: JSON.parse(String(values[4])),
        output: succeeded ? JSON.parse(String(values[5])) : null,
        errorSummary: succeeded ? null : values[5], startedAt: values[6], finishedAt: new Date(),
      });
      return { rows: [] };
    }
    if (sql.includes("UPDATE workflow_runs")) {
      const failed = sql.includes("'failed'");
      run.status = failed ? "failed" : "succeeded";
      run.output = JSON.parse(String(values[failed ? 2 : 1]));
      run.errorSummary = failed ? values[1] : null;
      run.finishedAt = new Date();
      return { rows: [] };
    }
    if (sql.includes("UPDATE workflows")) {
      workflow.definition = JSON.parse(String(values[1]));
      return { rowCount: 1, rows: [workflow] };
    }
    if (sql.includes("UPDATE skill_catalog")) return { rowCount: 1, rows: [] };
    throw new Error(`Unexpected query: ${sql}`);
  });
  return { portal, llm, queries, steps, workflow };
}

test("Workflow executes Prompt Agents and maps outputs across stages without HTTP calls", async (t) => {
  const definition: WorkflowDefinition = {
    stages: [
      { id: "first", knowledgeAgentIds: [], nodes: [{
        id: "one", kind: "agent", agent: "prompt-agent",
        inputMappings: [{ target: "message", source: "input.message" }],
      }] },
      { id: "second", knowledgeAgentIds: [], nodes: [{
        id: "two", kind: "agent", agent: "prompt-agent",
        inputMappings: [{ target: "message", source: "steps.one.content" }],
      }] },
    ],
  };
  const { portal, llm, steps } = setup(t, definition);
  const inputs: unknown[] = [];
  t.mock.method(globalThis, "fetch", async () => { throw new Error("Prompt Agent must not use HTTP"); });
  t.mock.method(llm, "runAgent", async (
    _agent: Parameters<LlmRunService["runAgent"]>[0],
    input: Parameters<LlmRunService["runAgent"]>[1],
  ) => {
    inputs.push(input);
    return {
      model: "gpt-5", content: inputs.length === 1 ? "first output" : "second output",
      finishReason: "stop", rounds: 1, toolCalls: [], usage: null,
    };
  });
  const result = await portal.runWorkflow("workflow", { message: "hello" }, testAccount);
  assert.equal(result.status, "succeeded");
  assert.deepEqual(inputs, [{ message: "hello" }, { message: "first output" }]);
  assert.equal(steps.length, 2);
  assert.ok(steps.every((step) => step.status === "succeeded"));
});

test("Workflow REST Skills use configured headers, path/query/body mappings and report HTTP failures", async (t) => {
  const api = skill("rest");
  const definition: WorkflowDefinition = { stages: [{ id: "api", knowledgeAgentIds: [], nodes: [{
    id: "call", kind: "skill", skill: api.id, inputMappings: [
      { target: "path.itemId", source: "input.itemId" },
      { target: "query.search", source: "input.search" },
      { target: "body.message", source: "input.message" },
    ],
  }] }] };
  const { portal, steps } = setup(t, definition, [api]);
  let status = 200;
  t.mock.method(globalThis, "fetch", async (...[url, init]: Parameters<typeof fetch>) => {
    assert.equal(String(url), "https://example.com/items/item%201?fixed=value&search=find");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("X-Test"), "configured");
    assert.equal(init?.body, JSON.stringify({ message: "hello" }));
    return new Response(JSON.stringify({ value: "response" }), { status });
  });
  const input = { itemId: "item 1", search: "find", message: "hello" };
  assert.equal((await portal.runWorkflow("workflow", input, testAccount)).status, "succeeded");
  status = 500;
  assert.equal((await portal.runWorkflow("workflow", input, testAccount)).status, "failed");
  assert.equal(steps.at(-1)?.status, "failed");
  assert.match(String(steps.at(-1)?.errorSummary), /500/);
});

test("Generic execution preserves the built-in robot example input and output contracts", async (t) => {
  const agents: TestAgent[] = workflowAgents.map((agent) => ({
    ...promptAgent, ...agent, kind: "rest", isBuiltin: true,
    baseUrl: "http://127.0.0.1:4320", executionPath: `/${agent.id}`,
  }));
  const { portal } = setup(t, legacyWorkflowDefinition, [], agents);
  const inputs = new Map<string, Record<string, unknown>>();
  t.mock.method(globalThis, "fetch", async (...[url, init]: Parameters<typeof fetch>) => {
    const name = new URL(String(url)).pathname.slice(1);
    inputs.set(name, JSON.parse(String(init?.body)));
    return new Response(JSON.stringify(
      name === "design" ? { urdf: "<robot />" } : name === "validation" ? { valid: true } : { path: [] },
    ));
  });
  const result = await portal.runWorkflow("workflow", { ...robotInput }, testAccount);
  assert.equal(result.status, "succeeded");
  assert.deepEqual(inputs.get("design")?.requirements, robotInput.requirements);
  assert.deepEqual(inputs.get("simulation")?.scenario, robotInput.scenario);
  assert.equal(inputs.get("simulation")?.urdf, "<robot />");
  assert.equal(inputs.get("validation")?.urdf, "<robot />");
});

test("Workflow REST Agents apply method, headers, query parameters and timeout config", async (t) => {
  const agent: TestAgent = {
    ...promptAgent,
    id: "rest-agent",
    kind: "rest",
    baseUrl: "https://example.com",
    executionPath: "/items/{itemId}",
    httpMethod: "PUT",
    restConfig: {
      headers: { "X-Agent": "configured" },
      queryParams: { fixed: "value" },
      bodyType: "json",
      bodyTemplate: "",
      timeoutMs: 5000,
    },
  };
  const definition: WorkflowDefinition = { stages: [{ id: "stage", knowledgeAgentIds: [], nodes: [{
    id: "node", kind: "agent", agent: agent.id,
  }] }] };
  const { portal } = setup(t, definition, [], [agent]);
  t.mock.method(globalThis, "fetch", async (...[url, init]: Parameters<typeof fetch>) => {
    assert.equal(String(url), "https://example.com/items/item%201?fixed=value");
    assert.equal(init?.method, "PUT");
    assert.equal(new Headers(init?.headers).get("X-Agent"), "configured");
    assert.equal(init?.body, JSON.stringify({ itemId: "item 1" }));
    return new Response(JSON.stringify({ ok: true }));
  });
  assert.equal((await portal.runWorkflow("workflow", { itemId: "item 1" }, testAccount)).status, "succeeded");
});

test("REST Agent connection test uses the configured request", async (t) => {
  const { portal } = setup(t, legacyWorkflowDefinition);
  t.mock.method(globalThis, "fetch", async (...[url, init]: Parameters<typeof fetch>) => {
    assert.equal(String(url), "https://example.com/run?fixed=value");
    assert.equal(init?.method, "PATCH");
    assert.equal(new Headers(init?.headers).get("X-Test"), "configured");
    assert.equal(init?.body, JSON.stringify({ message: "hello" }));
    return new Response(JSON.stringify({ ok: true }));
  });
  const result = await portal.testRestAgent({
    baseUrl: "https://example.com",
    executionPath: "/run",
    httpMethod: "PATCH",
    restConfig: {
      headers: { "X-Test": "configured" },
      queryParams: { fixed: "value" },
      bodyType: "json",
      bodyTemplate: "",
      timeoutMs: 5000,
    },
    input: { message: "hello" },
  });
  assert.deepEqual(result, { ok: true });
});

test("Workflow transform nodes map and convert actual run input", async (t) => {
  const definition: WorkflowDefinition = { stages: [{ id: "transform", knowledgeAgentIds: [], nodes: [{
    id: "normalize",
    kind: "transform",
    mode: "mapping",
    rules: [
      { source: "input.name", target: "requirements.robotName", operation: "string", required: true },
      { source: "input.length", target: "requirements.baseLength", operation: "number", required: true },
    ],
  }] }] };
  const { portal } = setup(t, definition);
  const result = await portal.runWorkflow("workflow", { name: "Rover", length: "0.42" }, testAccount);
  assert.equal(result.status, "succeeded");
  assert.deepEqual(result.output?.steps?.normalize, {
    requirements: { robotName: "Rover", baseLength: 0.42 },
  });
});

test("Workflow preflight rejects document nodes, missing Skills and private public dependencies", async (t) => {
  const document = skill("document");
  const api = skill("rest");
  const definition: WorkflowDefinition = { stages: [{ id: "stage", knowledgeAgentIds: [], nodes: [{
    id: "node", kind: "skill", skill: document.id,
  }] }] };
  const { portal, queries } = setup(t, definition, [document, api]);
  await assert.rejects(portal.runWorkflow("workflow", {}, testAccount), /Prompt Agent/);
  definition.stages[0]!.nodes = [{ id: "node", kind: "skill", skill: "missing" }];
  await assert.rejects(portal.runWorkflow("workflow", {}, testAccount), /Skill/);
  definition.stages[0]!.nodes = [{ id: "node", kind: "agent", agent: promptAgent.id }];
  await assert.rejects(portal.createWorkflow({
    name: "Public", visibility: "public", definition,
  }, testAccount), /공개 Agent/);
  definition.stages[0]!.nodes = [{
    id: "node", kind: "skill", skill: api.id,
    inputMappings: [{ target: "message", source: "input.message" }],
  }];
  await assert.rejects(portal.updateWorkflowDefinition("workflow", { definition }, testAccount), /path, query, body/);
  definition.stages[0]!.nodes = [{ id: "node", kind: "skill", skill: api.id }];
  await assert.rejects(portal.createWorkflow({
    name: "Public", visibility: "public", definition,
  }, testAccount), /공개 Skill/);
  assert.ok(!queries.some((sql) => sql.includes("INSERT INTO workflow_runs")));
});

test("Workflow allows empty drafts and rejects forward input references", async (t) => {
  const { portal, workflow } = setup(t, { stages: [] });
  const saved = await portal.updateWorkflowDefinition(workflow.id, { definition: { stages: [] } }, testAccount);
  assert.deepEqual(saved.definition, { stages: [] });
  await assert.rejects(portal.runWorkflow(workflow.id, {}, testAccount), /no configured nodes/);
  await assert.rejects(portal.updateWorkflowDefinition(workflow.id, {
    definition: { stages: [{ id: "stage", nodes: [{
      id: "one", kind: "agent", agent: promptAgent.id,
      inputMappings: [{ target: "message", source: "steps.later.content" }],
    }] }] },
  }, testAccount), /이전 노드/);
});

test("Skill deletion blocks Agent dependencies but allows unreferenced Skills", async (t) => {
  const document = skill("document");
  const agent = { ...promptAgent, skillIds: [document.id] };
  const { portal } = setup(t, { stages: [] }, [document], [agent]);
  await assert.rejects(portal.deleteSkill(document.id, testAccount), /Agent에서 사용/);
  agent.skillIds = [];
  assert.deepEqual(await portal.deleteSkill(document.id, testAccount), { deleted: true });
});

test("Public Agent Skill references and public dependents are protected", async (t) => {
  const document = skill("document");
  const agent: TestAgent = { ...promptAgent, visibility: "public", skillIds: [document.id] };
  const { portal } = setup(t, { stages: [] }, [document], [agent]);
  await assert.rejects(portal.createAgent({
    name: "Public Agent", description: "", kind: "prompt",
    systemPrompt: "Instructions", visibility: "public", skillIds: [document.id],
  }, testAccount), /공개 Skill/);
  document.visibility = "public";
  await assert.rejects(portal.updateSkill(document.id, { visibility: "private" }, testAccount), /공개 Agent/);
  await assert.rejects(portal.updateSkill(document.id, { kind: "rest" }, testAccount), /Agent에서 사용/);
});

test("Workflow run DTO accepts generic objects and rejects null, arrays and missing input", async () => {
  assert.deepEqual(await validate(plainToInstance(RunWorkflowDto, { input: { message: "hello" } })), []);
  assert.deepEqual(await validate(plainToInstance(RunWorkflowDto, robotInput)), []);
  for (const body of [{ input: null }, { input: [] }, {}]) {
    assert.ok((await validate(plainToInstance(RunWorkflowDto, body))).length > 0);
  }
});
