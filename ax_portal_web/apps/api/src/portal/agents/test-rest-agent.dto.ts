import { IsIn, IsInt, IsObject, IsOptional, IsString, IsUrl, Matches, Max, MaxLength, Min } from "class-validator";
import { EXECUTION_PATH_PATTERN, SKILL_HTTP_METHODS } from "../skills/skill-rest-config.js";

export class TestRestAgentDto {
  @IsUrl({ protocols: ["http", "https"], require_protocol: true, require_tld: false })
  @MaxLength(300)
  baseUrl!: string;

  @IsString()
  @Matches(EXECUTION_PATH_PATTERN)
  @MaxLength(120)
  executionPath!: string;

  @IsIn(SKILL_HTTP_METHODS)
  httpMethod!: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

  @IsOptional()
  @IsObject()
  restConfig?: Record<string, unknown>;

  @IsObject()
  input!: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(60000)
  timeoutMs?: number;
}
