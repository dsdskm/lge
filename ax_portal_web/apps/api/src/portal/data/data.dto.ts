import { Transform } from "class-transformer";
import { ArrayMaxSize, ArrayUnique, IsArray, IsOptional, IsString, Matches, MaxLength, ValidateIf } from "class-validator";
import { CreateToolDto, UpdateToolDto } from "../tools/tool.dto.js";

function normalizeTags({ value }: { value: unknown }) {
  const tags = typeof value === "string" ? value.split(",").filter((tag) => tag.trim()) : value;
  return Array.isArray(tags) ? tags.map((tag: unknown) =>
    typeof tag === "string" ? tag.trim().replace(/^#+/, "").toLowerCase() : tag) : tags;
}

export class CreateDataDto extends CreateToolDto {
  @Transform(normalizeTags)
  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  @Matches(/^[\p{L}\p{N}_-]+$/u, { each: true })
  tags: string[] = [];
}

export class UpdateDataDto extends UpdateToolDto {
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(normalizeTags)
  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  @Matches(/^[\p{L}\p{N}_-]+$/u, { each: true })
  tags?: string[];
}

export class DataQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  tag?: string;
}
