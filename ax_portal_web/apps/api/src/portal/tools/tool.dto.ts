import { Transform } from "class-transformer";
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
} from "class-validator";
import type { ResourceVisibility, ToolSourceType } from "@workflow/shared";

export class CreateToolDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(1000)
  description = "";

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(60)
  category?: string;

  @IsIn(["url", "file"])
  sourceType!: ToolSourceType;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsUrl({ protocols: ["http", "https"], require_protocol: true, require_tld: false })
  url?: string;

  @IsOptional()
  @IsIn(["public", "private"])
  visibility: ResourceVisibility = "private";
}

export class UpdateToolDto {
  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @MaxLength(60)
  category?: string;

  @IsOptional()
  @IsIn(["url", "file"])
  sourceType?: ToolSourceType;

  @IsOptional()
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsUrl({ protocols: ["http", "https"], require_protocol: true, require_tld: false })
  url?: string;

  @IsOptional()
  @IsIn(["public", "private"])
  visibility?: ResourceVisibility;
}
