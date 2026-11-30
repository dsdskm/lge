import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { APIError, AzureOpenAI, OpenAIError, type AzureClientOptions } from "openai";
import type {
  ChatCompletionMessage,
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";
import { EnvHttpProxyAgent, fetch as undiciFetch } from "undici";
import { validateAzureEndpoint } from "./azure-endpoint.js";
import {
  AZURE_DEFAULT_ENDPOINT,
  AZURE_DEFAULT_MODEL,
  AZURE_MAX_ATTEMPTS,
  AZURE_MAX_COMPLETION_TOKENS,
  AZURE_MAX_CONCURRENT_CALLS,
  AZURE_MODEL_API_VERSIONS,
  AZURE_MODELS,
  AZURE_REQUEST_TIMEOUT_MS,
  type AzureModel,
  isAzureModel,
} from "./llm.constants.js";

export interface AzureSamplingOptions {
  temperature?: number;
  topP?: number;
  frequencyPenalty?: number;
  maxCompletionTokens?: number;
}

export interface AzureCompletionInput {
  model?: AzureModel;
  messages: ChatCompletionMessageParam[];
  options?: AzureSamplingOptions;
  tools?: ChatCompletionTool[];
}

export interface AzureCompletionOutput {
  model: AzureModel;
  message: ChatCompletionMessage;
  finishReason: string | null;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number } | null;
}

export interface AzureChatInput {
  system: string;
  user: string;
  model?: AzureModel;
  temperature?: number;
}

// HTTPS_PROXY / NO_PROXY 환경변수를 따른다 (Node 기본 fetch 는 프록시를 쓰지 않는다).
const proxyAgent = new EnvHttpProxyAgent();
const proxyFetch = ((input: unknown, init?: unknown) =>
  undiciFetch(input as string, { ...(init as object), dispatcher: proxyAgent } as never)) as unknown as NonNullable<
  AzureClientOptions["fetch"]
>;

class Semaphore {
  private active = 0;
  private readonly queue: (() => void)[] = [];

  constructor(private readonly limit: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active < this.limit) {
      this.active += 1;
    } else {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    }
    try {
      return await task();
    } finally {
      const next = this.queue.shift();
      if (next) next();
      else this.active -= 1;
    }
  }
}

@Injectable()
export class AzureOpenAIService {
  private readonly logger = new Logger(AzureOpenAIService.name);
  private readonly limiter = new Semaphore(AZURE_MAX_CONCURRENT_CALLS);

  constructor(private readonly config: ConfigService) {}

  status() {
    return {
      configured: this.apiKey() !== "",
      endpoint: this.endpoint(),
      defaultModel: this.defaultModel(),
      models: AZURE_MODELS,
    };
  }

  /** 단순 system/user 호출. 빈 응답이면 예외를 던진다. */
  async chat(input: AzureChatInput): Promise<AzureCompletionOutput & { content: string }> {
    const temperature = input.temperature;
    const out = await this.complete({
      model: input.model,
      messages: [
        { role: "system", content: input.system },
        { role: "user", content: input.user },
      ],
      options: temperature !== undefined ? { temperature } : undefined,
    });
    return { ...out, content: requireText(out) };
  }

  /** Chat Completions 를 한 번 호출한다. 도구 호출(tool_calls)을 그대로 돌려준다. */
  async complete(input: AzureCompletionInput): Promise<AzureCompletionOutput> {
    const apiKey = this.apiKey();
    if (!apiKey) {
      throw new ServiceUnavailableException("Azure API 키가 없습니다. .env 의 AZURE_OPENAI_API_KEY 를 설정하세요.");
    }
    const model = input.model ?? this.defaultModel();
    if (!isAzureModel(model)) {
      throw new BadRequestException(`지원하지 않는 모델입니다: ${model}`);
    }
    let endpoint: string;
    try {
      endpoint = validateAzureEndpoint(this.endpoint());
    } catch (error) {
      throw new ServiceUnavailableException((error as Error).message);
    }

    // deployment 이름 = 모델 이름. api_version 은 모델별 고정값을 쓴다.
    const client = new AzureOpenAI({
      endpoint,
      apiVersion: AZURE_MODEL_API_VERSIONS[model],
      apiKey,
      deployment: model,
      timeout: AZURE_REQUEST_TIMEOUT_MS,
      maxRetries: AZURE_MAX_ATTEMPTS - 1,
      fetch: proxyFetch,
    });

    const opts = input.options ?? {};
    let response;
    try {
      response = await this.limiter.run(() =>
        client.chat.completions.create({
          model,
          messages: input.messages,
          max_completion_tokens: opts.maxCompletionTokens ?? AZURE_MAX_COMPLETION_TOKENS,
          // undefined 인 샘플링 옵션은 보내지 않는다.
          ...(opts.temperature !== undefined ? { temperature: opts.temperature } : {}),
          ...(opts.topP !== undefined ? { top_p: opts.topP } : {}),
          ...(opts.frequencyPenalty !== undefined ? { frequency_penalty: opts.frequencyPenalty } : {}),
          ...(input.tools?.length ? { tools: input.tools } : {}),
        }),
      );
    } catch (error) {
      throw this.toUpstreamError(error, apiKey);
    }

    const choice = response.choices[0];
    if (!choice) {
      throw new BadGatewayException("Azure 응답에 choices 가 없습니다.");
    }
    const usage = response.usage;
    return {
      model,
      message: choice.message,
      finishReason: choice.finish_reason,
      usage: usage
        ? {
            promptTokens: usage.prompt_tokens,
            completionTokens: usage.completion_tokens,
            totalTokens: usage.total_tokens,
          }
        : null,
    };
  }

  private toUpstreamError(error: unknown, apiKey: string) {
    if (error instanceof APIError) {
      // Azure 지원 문의용 request id 는 서버 로그에만 남긴다.
      this.logger.warn(`Azure request failed status=${error.status ?? "-"} request_id=${error.requestID ?? "-"}`);
      return new BadGatewayException(
        redact(`Azure 응답 오류 ${error.status ?? ""}: ${error.message}`.slice(0, 1000), apiKey),
      );
    }
    if (error instanceof OpenAIError) {
      return new BadGatewayException(redact(`Azure OpenAI 호출 실패: ${error.message}`, apiKey));
    }
    return error;
  }

  private apiKey(): string {
    return (this.config.get<string>("AZURE_OPENAI_API_KEY") ?? "").trim();
  }

  private endpoint(): string {
    return (this.config.get<string>("AZURE_OPENAI_ENDPOINT") ?? "").trim() || AZURE_DEFAULT_ENDPOINT;
  }

  private defaultModel(): AzureModel {
    const value = (this.config.get<string>("AZURE_OPENAI_MODEL") ?? "").trim();
    return isAzureModel(value) ? value : AZURE_DEFAULT_MODEL;
  }
}

/** 응답 본문이 비어 있으면 원인을 설명하는 예외를 던진다. */
export function requireText(out: AzureCompletionOutput): string {
  const content = out.message.content ?? "";
  if (!content.trim()) {
    if (out.finishReason === "length") {
      throw new BadGatewayException(
        "출력 토큰을 추론에 모두 써서 응답이 비었습니다. 입력을 줄이거나 최대 출력 토큰을 늘리세요.",
      );
    }
    throw new BadGatewayException(`모델이 빈 응답을 돌려줬습니다 (finish=${out.finishReason}).`);
  }
  return content;
}

function redact(message: string, secret: string): string {
  return secret ? message.split(secret).join("[REDACTED]") : message;
}
