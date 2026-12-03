import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsDefined,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ValidateIf,
} from "class-validator";
import {
  AZURE_MAX_COMPLETION_TOKENS_LIMIT,
  LLM_MODEL_IDS,
  type LlmModel,
} from "../llm.constants.js";

export class SamplingOptionsDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  temperature?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  topP?: number;

  @IsOptional()
  @IsNumber()
  @Min(-2)
  @Max(2)
  frequencyPenalty?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(AZURE_MAX_COMPLETION_TOKENS_LIMIT)
  maxCompletionTokens?: number;
}

export class ConversationMessageDto {
  @IsIn(["user", "assistant"])
  role!: "user" | "assistant";

  @IsString()
  @MaxLength(100000)
  content!: string;
}

export class RunRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  system?: string;

  @ValidateIf((request: RunRequestDto) => !request.messages?.length)
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100000)
  user?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => ConversationMessageDto)
  messages?: ConversationMessageDto[];

  @IsOptional()
  @IsIn(LLM_MODEL_IDS)
  model?: LlmModel;

  @IsOptional()
  @ValidateNested()
  @Type(() => SamplingOptionsDto)
  options?: SamplingOptionsDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  skillIds?: string[];
}
