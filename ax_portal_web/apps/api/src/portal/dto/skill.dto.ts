import { Transform, Type } from "class-transformer";
import { EXECUTION_PATH_PATTERN, SKILL_HTTP_METHODS } from "../skill-rest-config.js";
import {
  IsArray,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  ValidateNested,
} from "class-validator";

export class SkillMappingDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(240)
  target!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(240)
  source!: string;
}

export class CreateSkillDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name!: string;

  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  description = "";

  @IsIn(["mapping", "rest", "document"])
  kind!: "mapping" | "rest" | "document";

  @IsOptional()
  @IsUrl({ protocols: ["http", "https"], require_protocol: true, require_tld: false })
  baseUrl?: string;

  @IsOptional()
  @IsString()
  @Matches(EXECUTION_PATH_PATTERN)
  executionPath?: string;

  @IsOptional()
  @IsIn(SKILL_HTTP_METHODS)
  httpMethod?: "GET" | "POST" | "PUT" | "PATCH";

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  guidance?: string;

  @IsOptional()
  @IsObject()
  restConfig?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  inputSchema?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  outputSchema?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SkillMappingDto)
  mapping?: SkillMappingDto[];

  @IsOptional()
  @IsString()
  @MaxLength(100000)
  markdown?: string;

  @IsOptional()
  @IsArray()
  attachments?: Array<{
    name: string;
    mimeType: string;
    size: number;
    content: string;
  }>;

  @IsOptional()
  @IsIn(["public", "private"])
  visibility: "public" | "private" = "private";
}

export class UpdateSkillDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsIn(["mapping", "rest", "document"])
  kind?: "mapping" | "rest" | "document";

  @IsOptional()
  @IsUrl({ protocols: ["http", "https"], require_protocol: true, require_tld: false })
  baseUrl?: string;

  @IsOptional()
  @IsString()
  @Matches(EXECUTION_PATH_PATTERN)
  executionPath?: string;

  @IsOptional()
  @IsIn(SKILL_HTTP_METHODS)
  httpMethod?: "GET" | "POST" | "PUT" | "PATCH";

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  guidance?: string;

  @IsOptional()
  @IsObject()
  restConfig?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  inputSchema?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  outputSchema?: Record<string, unknown>;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SkillMappingDto)
  mapping?: SkillMappingDto[];

  @IsOptional()
  @IsString()
  @MaxLength(100000)
  markdown?: string;

  @IsOptional()
  @IsArray()
  attachments?: Array<{
    name: string;
    mimeType: string;
    size: number;
    content: string;
  }>;

  @IsOptional()
  @IsIn(["public", "private"])
  visibility?: "public" | "private";
}
