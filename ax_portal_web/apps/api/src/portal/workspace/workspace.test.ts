import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { ConfigService } from "@nestjs/config";
import type { WorkspaceItem } from "@workflow/shared";
import { AccountService } from "../../auth/account.service.js";
import { testAccount } from "../../auth/test-account.js";
import { DatabaseService } from "../../database/database.service.js";
import { PortalService } from "../core/portal.service.js";
import { ToolsService } from "../tools/tools.service.js";
import { WorkspaceController } from "./workspace.controller.js";
import { AzureOpenAIService } from "../../llm/azure-openai.service.js";
import { ClaudeCliService } from "../../llm/claude-cli.service.js";
import { LlmRunService } from "../../llm/llm-run.service.js";

function setup(
  t: TestContext,
  resources: Array<WorkspaceItem & { createdById?: string | null }>,
) {
  const config = new ConfigService();
  const database = new DatabaseService(config);
  const accounts = new AccountService(database);
  const portal = new PortalService(database, config, accounts,
    new LlmRunService(new AzureOpenAIService(config), new ClaudeCliService(), accounts));
  const tools = new ToolsService(database, config, accounts);
  t.after(() => database.end());
  for (const method of ["listWorkflows", "listAgents", "listSkills"] as const) {
    t.mock.method(portal, method, async () => resources);
  }
  t.mock.method(tools, "listTools", async () => resources);
  return { controller: new WorkspaceController(portal, tools), portal };
}

test("Workspace includes only the signed-in creator's public and private resources", async (t) => {
  const { controller } = setup(t, [
    { id: "own-private", name: "Private", description: "", visibility: "private", createdById: "test" },
    { id: "own-public", name: "Public", description: "", visibility: "public", createdById: "test" },
    { id: "other-public", name: "Other", description: "", visibility: "public", createdById: "other" },
    { id: "system", name: "System", description: "", visibility: "public", createdById: null },
    { id: "legacy", name: "Legacy", description: "", visibility: "public" },
  ]);
  const ownWorkspace = await controller.getWorkspace({ authUser: testAccount });
  for (const key of ["workflows", "agents", "skills", "tools"] as const) {
    assert.deepEqual(ownWorkspace[key], [
      { id: "own-private", name: "Private", description: "", visibility: "private" },
      { id: "own-public", name: "Public", description: "", visibility: "public" },
    ]);
  }
  const otherWorkspace = await controller.getWorkspace({
    authUser: { ...testAccount, id: "other" },
  });
  for (const key of ["workflows", "agents", "skills", "tools"] as const) {
    assert.deepEqual(otherWorkspace[key].map((item) => item.id), ["other-public"]);
  }
});

test("Workspace returns all four empty lists for a user without resources", async (t) => {
  const { controller } = setup(t, []);
  assert.deepEqual(await controller.getWorkspace({ authUser: testAccount }), {
    workflows: [], agents: [], skills: [], tools: [],
  });
});

test("Workspace surfaces resource loading failures instead of returning partial data", async (t) => {
  const { controller, portal } = setup(t, []);
  const failure = new Error("Skill loading failed");
  t.mock.method(portal, "listSkills", async () => { throw failure; });
  await assert.rejects(controller.getWorkspace({ authUser: testAccount }), failure);
});
