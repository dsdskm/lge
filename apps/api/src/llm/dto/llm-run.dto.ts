import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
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
} from "class-validator";
import { AZURE_MAX_COMPLETION_TOKENS_LIMIT, AZURE_MODELS, type AzureModel } from "../llm.constants.js";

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

export class RunRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  system?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100000)
  user!: string;

  @IsOptional()
  @IsIn(AZURE_MODELS)
  model?: AzureModel;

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
