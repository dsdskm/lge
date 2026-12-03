import { Transform } from "class-transformer";
import {
  IsNotEmpty,
  IsOptional,
  IsObject,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  IsIn,
  IsArray,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { AgentAttachmentDto } from "./create-agent.dto.js";
import { LLM_MODEL_IDS } from "../../llm/llm.constants.js";

export class UpdateAgentDto {
  @IsOptional()
  @IsIn(["rest", "prompt", "copilot-link"])
  kind?: "rest" | "prompt" | "copilot-link";
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  stageId?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsUrl({
    protocols: ["http", "https"],
    require_protocol: true,
    require_tld: false,
  })
  @MaxLength(300)
  baseUrl?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(4000)
  guidance?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\/(?:[A-Za-z0-9._~-]+\/?)*$/)
  @MaxLength(120)
  executionPath?: string;

  @IsOptional()
  @IsObject()
  inputSchema?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  outputSchema?: Record<string, unknown>;

  @IsOptional()
  @IsIn(["public", "private"])
  visibility?: "public" | "private";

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
