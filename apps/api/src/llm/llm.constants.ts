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

export const AZURE_MAX_COMPLETION_TOKENS = 16384;
export const AZURE_MAX_COMPLETION_TOKENS_LIMIT = 131072;
export const AZURE_REQUEST_TIMEOUT_MS = 600_000;
export const AZURE_MAX_ATTEMPTS = 3; // SDK maxRetries = AZURE_MAX_ATTEMPTS - 1
export const AZURE_MAX_CONCURRENT_CALLS = 3;

export function isAzureModel(value: string): value is AzureModel {
  return Object.prototype.hasOwnProperty.call(AZURE_MODEL_API_VERSIONS, value);
}
