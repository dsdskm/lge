import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import type { Skill } from "@workflow/shared";
import type { AzureCompletionInput, AzureCompletionOutput } from "./azure-openai.service.js";

const { BadRequestException, BadGatewayException } = await import("@nestjs/common");
const { runWithSkills } = await import("./llm-run.service.js");
const { skillToolName, skillTools, invokeRestSkill } = await import("./skill-tools.js");

function restSkill(overrides: Partial<Skill> = {}): Skill {
  return {
    id: "design-validation-rest",
    name: "설계 검증 API",
    description: "외부 검증 REST 엔드포인트",
    kind: "rest",
    baseUrl: "http://127.0.0.1:4310",
    executionPath: "/health",
    httpMethod: "GET",
    inputSchema: { type: "object", properties: { urdf: { type: "string" } } },
    outputSchema: {},
    mapping: [],
    isActive: true,
    ...overrides,
  };
}

function toolName(tool: unknown): string {
  return (tool as { function: { name: string } }).function.name;
}

function output(partial: Partial<AzureCompletionOutput["message"]>, finishReason = "stop"): AzureCompletionOutput {
  return {
    model: "gpt-5",
    message: { role: "assistant", content: null, refusal: null, ...partial } as AzureCompletionOutput["message"],
    finishReason,
    usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
  };
}

describe("skill tools", () => {
  it("maps skill ids to OpenAI-safe tool names", () => {
    assert.equal(skillToolName({ id: "a.b c/d" }), "a_b_c_d");
  });

  it("exposes only callable REST skills as function tools", () => {
    const tools = skillTools([
      restSkill(),
      restSkill({ id: "map-only", kind: "mapping", baseUrl: null, executionPath: null }),
      restSkill({ id: "inactive", isActive: false }),
    ]);
    assert.deepEqual(tools.map((tool) => toolName(tool)), ["design-validation-rest"]);
  });
});

describe("runWithSkills", () => {
  it("runs a tool call against the REST skill and returns the final answer", async () => {
    const seenInputs: AzureCompletionInput[] = [];
    const replies = [
      output({
        tool_calls: [
          {
            id: "call_1",
            type: "function",
            function: { name: "design-validation-rest", arguments: "{}" },
          },
        ],
      } as never, "tool_calls"),
      output({ content: "검증 완료" }),
    ];
    const result = await runWithSkills(
      { user: "URDF 검증해줘", skillIds: ["design-validation-rest"] },
      {
        skills: [restSkill()],
        complete: async (input) => {
          seenInputs.push(input);
          return replies.shift()!;
        },
        fetchImpl: async () => new Response(JSON.stringify({ valid: true }), { status: 200 }),
      },
    );

    assert.equal(result.content, "검증 완료");
    assert.equal(result.rounds, 2);
    assert.equal(result.toolCalls.length, 1);
    assert.equal(result.toolCalls[0]!.ok, true);
    assert.deepEqual(result.toolCalls[0]!.body, { valid: true });
    assert.equal(result.usage?.totalTokens, 30);
    assert.equal(toolName(seenInputs[0]!.tools![0]!), "design-validation-rest");
    const toolMessage = seenInputs[1]!.messages.at(-1) as { role: string; tool_call_id: string };
    assert.equal(toolMessage.role, "tool");
    assert.equal(toolMessage.tool_call_id, "call_1");
  });

  it("sends no tools when no skill is selected", async () => {
    let received: AzureCompletionInput | null = null;
    await runWithSkills(
      { user: "hi" },
      {
        skills: [restSkill()],
        complete: async (input) => {
          received = input;
          return output({ content: "hello" });
        },
      },
    );
    assert.equal(received!.tools, undefined);
  });

  it("rejects mapping skills and unknown skill ids", async () => {
    const complete = async () => output({ content: "x" });
    await assert.rejects(
      runWithSkills({ user: "u", skillIds: ["map"] }, {
        skills: [restSkill({ id: "map", kind: "mapping", baseUrl: null, executionPath: null })],
        complete,
      }),
      BadRequestException,
    );
    await assert.rejects(
      runWithSkills({ user: "u", skillIds: ["missing"] }, { skills: [], complete }),
      BadRequestException,
    );
  });

  it("stops after the maximum number of tool rounds", async () => {
    const looping = async () =>
      output({
        tool_calls: [{ id: "c", type: "function", function: { name: "design-validation-rest", arguments: "{}" } }],
      } as never, "tool_calls");
    await assert.rejects(
      runWithSkills({ user: "u", skillIds: ["design-validation-rest"] }, {
        skills: [restSkill()],
        complete: looping,
        fetchImpl: async () => new Response("{}", { status: 200 }),
      }),
      BadGatewayException,
    );
  });
});

describe("invokeRestSkill", () => {
  it("sends GET arguments as query parameters", async () => {
    let requested = "";
    const result = await invokeRestSkill(
      restSkill(),
      { urdf: "robot", count: 2 },
      async (url) => {
        requested = String(url);
        return new Response("plain text", { status: 201 });
      },
    );
    assert.equal(requested, "http://127.0.0.1:4310/health?urdf=robot&count=2");
    assert.equal(result.ok, true);
    assert.equal(result.status, 201);
    assert.equal(result.body, "plain text");
  });

  it("sends non-GET arguments as a JSON body", async () => {
    let body = "";
    await invokeRestSkill(
      restSkill({ httpMethod: "POST" }),
      { urdf: "robot" },
      async (_url, init) => {
        body = String(init?.body);
        return new Response("{}", { status: 200 });
      },
    );
    assert.equal(body, JSON.stringify({ urdf: "robot" }));
  });
});
