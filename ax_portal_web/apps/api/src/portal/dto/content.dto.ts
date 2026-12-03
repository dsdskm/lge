import { Transform } from "class-transformer";
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  ValidateIf,
} from "class-validator";
import type {
  ContentKind,
  ContentStatus,
  ResourceVisibility,
} from "@workflow/shared";

const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

export class CreateContentDto {
  @IsIn(["article", "post", "resource", "video"])
  kind!: ContentKind;

  @IsIn(["draft", "published"])
  status: ContentStatus = "draft";

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  summary = "";

  @IsString()
  @MaxLength(100000)
  body = "";

  @IsOptional()
  @Transform(trim)
  @ValidateIf((_object, value) => value !== "")
  @IsUrl({
    protocols: ["http", "https"],
    require_protocol: true,
    require_tld: false,
  })
  url?: string;

  @Transform(trim)
  @IsString()
  @MaxLength(100)
  author = "";

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  category?: string;

  @IsOptional()
  @IsIn(["public", "private"])
  visibility: ResourceVisibility = "private";
}

export class UpdateContentDto {
  @IsOptional()
  @IsIn(["article", "post", "resource", "video"])
  kind?: ContentKind;

  @IsOptional()
  @IsIn(["draft", "published"])
  status?: ContentStatus;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  summary?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100000)
  body?: string;

  @IsOptional()
  @Transform(trim)
  @ValidateIf((_object, value) => value !== "")
  @IsUrl({
    protocols: ["http", "https"],
    require_protocol: true,
    require_tld: false,
  })
  url?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  author?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  category?: string;

  @IsOptional()
  @IsIn(["public", "private"])
  visibility?: ResourceVisibility;
}
