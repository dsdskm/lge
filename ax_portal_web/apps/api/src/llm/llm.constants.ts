export const AZURE_DEFAULT_ENDPOINT = "https://apim-rndinsgt.azure-api.net/dea-ai";

// 모델별 api_version은 고정값이다. 사용자 입력으로 받지 않는다.
export const AZURE_MODEL_API_VERSIONS = {
  "gpt-5": "2025-04-01-preview",
  "gpt-5.5": "2025-04-01-preview",
  "gpt-5.6-terra": "2025-04-01-preview",
  "gpt-6.1-sol": "2025-04-01-preview",
  "gpt-6.2-sol": "2025-04-01-preview",
  "gpt-6.2-astra": "2025-04-01-preview",
} as const;

export type AzureModel = keyof typeof AZURE_MODEL_API_VERSIONS;

export const AZURE_MODELS = Object.keys(AZURE_MODEL_API_VERSIONS) as AzureModel[];
export const AZURE_DEFAULT_MODEL: AzureModel = "gpt-5";
export const CLAUDE_CLI_MODEL_ID = "claude-cli" as const;
export const CLAUDE_CLI_MODEL_ALIASES = {
  [CLAUDE_CLI_MODEL_ID]: undefined,
  "claude-cli-sonnet": "sonnet",
  "claude-cli-opus": "opus",
  "claude-cli-haiku": "haiku",
} as const;
export type ClaudeCliModel = keyof typeof CLAUDE_CLI_MODEL_ALIASES;
export type LlmModel = AzureModel | ClaudeCliModel;
export const LLM_MAX_TOOL_ROUNDS = 5;
export const LLM_MAX_SKILLS = 20;

export const LLM_MODEL_OPTIONS = [
  ...AZURE_MODELS.map((id) => ({ id, label: id, provider: "azure" as const })),
  { id: CLAUDE_CLI_MODEL_ID, label: "Claude Opus 5.5 (기본값)", provider: "claude-cli" as const },
  { id: "claude-cli-sonnet", label: "Claude Sonnet", provider: "claude-cli" as const },
  { id: "claude-cli-opus", label: "Claude Opus", provider: "claude-cli" as const },
  { id: "claude-cli-haiku", label: "Claude Haiku", provider: "claude-cli" as const },
];
export const LLM_MODEL_IDS = LLM_MODEL_OPTIONS.map((model) => model.id);

export function isClaudeCliModel(value: string): value is ClaudeCliModel {
  return Object.prototype.hasOwnProperty.call(CLAUDE_CLI_MODEL_ALIASES, value);
}

export const AZURE_MAX_COMPLETION_TOKENS = 16384;
export const AZURE_MAX_COMPLETION_TOKENS_LIMIT = 131072;
export const AZURE_REQUEST_TIMEOUT_MS = 600_000;
export const AZURE_MAX_ATTEMPTS = 3; // SDK maxRetries = AZURE_MAX_ATTEMPTS - 1
export const AZURE_MAX_CONCURRENT_CALLS = 3;

export function isAzureModel(value: string): value is AzureModel {
  return Object.prototype.hasOwnProperty.call(AZURE_MODEL_API_VERSIONS, value);
}
