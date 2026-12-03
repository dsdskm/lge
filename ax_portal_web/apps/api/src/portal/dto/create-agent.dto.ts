import { Transform } from "class-transformer";
import {
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  IsIn,
  IsArray,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { LLM_MODEL_IDS } from "../../llm/llm.constants.js";

export class AgentAttachmentDto {
  @IsString()
  @MaxLength(255)
  name!: string;

  @IsString()
  @MaxLength(150)
  mimeType!: string;

  @IsOptional()
  size = 0;

  @IsString()
  @MaxLength(1_000_000)
  content!: string;
}

export class CreateAgentDto {
  @IsOptional()
  @IsIn(["rest", "prompt", "copilot-link"])
  kind: "rest" | "prompt" | "copilot-link" = "rest";

  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  stageId!: string;

  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  description!: string;

  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsUrl({
    protocols: ["http", "https"],
    require_protocol: true,
    require_tld: false,
  })
  @MaxLength(300)
  @IsOptional()
  baseUrl?: string;

  @IsString()
  @Matches(/^\/(?:[A-Za-z0-9._~-]+\/?)*$/)
  @MaxLength(120)
  @IsOptional()
  executionPath?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(4000)
  guidance?: string;

  @IsOptional()
  @IsObject()
  inputSchema?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  outputSchema?: Record<string, unknown>;

  @IsOptional()
  @IsIn(["public", "private"])
  visibility: "public" | "private" = "private";

  @IsOptional()
  @IsIn(LLM_MODEL_IDS)
  model?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16000)
  systemPrompt?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  skillIds?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AgentAttachmentDto)
  attachments?: AgentAttachmentDto[];

  @IsOptional()
  @IsUrl({
    protocols: ["https"],
    require_protocol: true,
    require_tld: false,
  })
  linkUrl?: string;
}
