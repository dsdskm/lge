import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsBoolean,
  IsString,
  MaxLength,
  Matches,
  ValidateNested,
} from "class-validator";
import { knowledgeAgents } from "@workflow/shared";
import type { KnowledgeAgentId } from "@workflow/shared";

const knowledgeAgentIds = knowledgeAgents.map((agent) => agent.id);

export class WorkflowMappingDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  target!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(240)
  source!: string;
}

export class WorkflowTransformRuleDto extends WorkflowMappingDto {
  @IsOptional()
  @IsIn(["copy", "string", "number", "boolean", "json", "template", "uppercase", "lowercase", "split", "join"])
  operation?: "copy" | "string" | "number" | "boolean" | "json" | "template" | "uppercase" | "lowercase" | "split" | "join";

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  argument?: string;

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsOptional()
  fallback?: unknown;
}

export class WorkflowNodeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  id!: string;

  @IsIn(["agent", "skill", "transform"])
  kind!: "agent" | "skill" | "transform";

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-z0-9][a-z0-9-]{0,80}$/)
  agent?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  customGuidance?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-z0-9][a-z0-9-]{0,80}$/)
  skill?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => WorkflowMappingDto)
  mappings?: WorkflowMappingDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => WorkflowMappingDto)
  inputMappings?: WorkflowMappingDto[];

  @IsOptional()
  @IsIn(["mapping", "llm"])
  mode?: "mapping" | "llm";

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => WorkflowTransformRuleDto)
  rules?: WorkflowTransformRuleDto[];

  @IsOptional()
  @IsString()
  @MaxLength(100)
  model?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  instructions?: string;
}

export class WorkflowStageDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[a-z0-9][a-z0-9-]{0,80}$/)
  id!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => WorkflowNodeDto)
  nodes!: WorkflowNodeDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(knowledgeAgents.length)
  @ArrayUnique()
  @IsIn(knowledgeAgentIds, { each: true })
  knowledgeAgentIds?: KnowledgeAgentId[];
}

export class WorkflowDefinitionDto {
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => WorkflowStageDto)
  stages!: WorkflowStageDto[];
}

export class UpdateWorkflowDefinitionDto {
  @IsOptional()
  @IsIn(["public", "private"])
  visibility?: "public" | "private";

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsObject()
  @ValidateNested()
  @Type(() => WorkflowDefinitionDto)
  definition!: WorkflowDefinitionDto;
}
