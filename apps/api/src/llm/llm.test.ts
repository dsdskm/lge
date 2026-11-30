import { strict as assert } from "node:assert";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";

// 로컬 mock 서버 호출이 프록시를 거치지 않도록 먼저 설정한다.
process.env.NO_PROXY = [process.env.NO_PROXY, "127.0.0.1,localhost"].filter(Boolean).join(",");
const { BadGatewayException, BadRequestException, ServiceUnavailableException } = await import("@nestjs/common");
const { AzureOpenAIService } = await import("./azure-openai.service.js");
const { validateAzureEndpoint } = await import("./azure-endpoint.js");

const TEST_KEY = "test-key-123";

type Seen = { url: string; apiKey: string | undefined; body: Record<string, unknown> };
let seen: Seen | null = null;
let nextResponse: { status: number; body: unknown } = { status: 200, body: okBody("안녕하세요", "stop") };

function okBody(content: string, finishReason: string) {
  return {
    id: "chatcmpl-test",
    object: "chat.completion",
    created: 0,
    model: "gpt-5",
    choices: [
      { index: 0, message: { role: "assistant", content }, finish_reason: finishReason, logprobs: null },
    ],
    usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 },
  };
}

let server: Server;
let baseUrl: string;

before(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      seen = {
        url: req.url ?? "",
        apiKey: req.headers["api-key"] as string | undefined,
        body: JSON.parse(raw || "{}") as Record<string, unknown>,
      };
      res.writeHead(nextResponse.status, { "content-type": "application/json" });
      res.end(JSON.stringify(nextResponse.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  // 실제 설정과 같이 base 경로(/dea-ai)가 붙은 endpoint 로 검증한다.
  baseUrl = `http://127.0.0.1:${port}/dea-ai`;
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

function makeService(values: Record<string, string>) {
  return new AzureOpenAIService({ get: (key: string) => values[key] } as never);
}

describe("validateAzureEndpoint", () => {
  it("accepts an https base URL and strips the trailing slash", () => {
    assert.equal(
      validateAzureEndpoint("https://apim-rndinsgt.azure-api.net/dea-ai/"),
      "https://apim-rndinsgt.azure-api.net/dea-ai",
    );
  });

  it("allows http only for loopback hosts", () => {
    assert.equal(validateAzureEndpoint("http://127.0.0.1:9999"), "http://127.0.0.1:9999");
    assert.throws(() => validateAzureEndpoint("http://example.com/dea-ai"), /https/);
  });

  it("rejects query strings and credentials", () => {
    assert.throws(() => validateAzureEndpoint("https://example.com/dea-ai?api-key=x"), /쿼리/);
    assert.throws(() => validateAzureEndpoint("https://user:pw@example.com/dea-ai"), /쿼리/);
  });
});

describe("AzureOpenAIService.chat", () => {
  it("calls the deployment path with fixed api-version, api-key and max_completion_tokens", async () => {
    nextResponse = { status: 200, body: okBody("안녕하세요", "stop") };
    const service = makeService({ AZURE_OPENAI_API_KEY: TEST_KEY, AZURE_OPENAI_ENDPOINT: baseUrl });

    const result = await service.chat({ system: "간결하게 답하세요.", user: "ping" });

    assert.equal(result.content, "안녕하세요");
    assert.equal(result.model, "gpt-5");
    assert.ok(seen);
    assert.ok(
      seen.url.startsWith("/dea-ai/openai/deployments/gpt-5/chat/completions"),
      `unexpected path: ${seen.url}`,
    );
    assert.ok(seen.url.includes("api-version=2025-04-01-preview"), `unexpected query: ${seen.url}`);
    assert.equal(seen.apiKey, TEST_KEY);
    assert.equal(seen.body.max_completion_tokens, 16384);
    assert.equal("max_tokens" in seen.body, false);
    assert.equal("temperature" in seen.body, false, "temperature must not be sent when unset");
    assert.equal((seen.body.messages as unknown[]).length, 2);
  });

  it("sends temperature only when it is given", async () => {
    nextResponse = { status: 200, body: okBody("ok", "stop") };
    const service = makeService({ AZURE_OPENAI_API_KEY: TEST_KEY, AZURE_OPENAI_ENDPOINT: baseUrl });

    await service.chat({ system: "s", user: "u", temperature: 0.2 });

    assert.equal(seen?.body.temperature, 0.2);
  });

  it("throws ServiceUnavailableException when the API key is missing", async () => {
    const service = makeService({ AZURE_OPENAI_ENDPOINT: baseUrl });
    await assert.rejects(service.chat({ system: "s", user: "u" }), ServiceUnavailableException);
  });

  it("throws BadRequestException for an unsupported model", async () => {
    const service = makeService({ AZURE_OPENAI_API_KEY: TEST_KEY, AZURE_OPENAI_ENDPOINT: baseUrl });
    await assert.rejects(service.chat({ system: "s", user: "u", model: "gpt-9" as never }), BadRequestException);
  });

  it("maps upstream HTTP errors to BadGatewayException without leaking the key", async () => {
    nextResponse = { status: 401, body: { error: { message: "Access denied" } } };
    const service = makeService({ AZURE_OPENAI_API_KEY: TEST_KEY, AZURE_OPENAI_ENDPOINT: baseUrl });

    await assert.rejects(service.chat({ system: "s", user: "u" }), (error: unknown) => {
      assert.ok(error instanceof BadGatewayException);
      assert.equal(JSON.stringify(error).includes(TEST_KEY), false);
      return true;
    });
  });

  it("explains an empty response caused by the token limit", async () => {
    nextResponse = { status: 200, body: okBody("", "length") };
    const service = makeService({ AZURE_OPENAI_API_KEY: TEST_KEY, AZURE_OPENAI_ENDPOINT: baseUrl });

    await assert.rejects(service.chat({ system: "s", user: "u" }), BadGatewayException);
  });
});
