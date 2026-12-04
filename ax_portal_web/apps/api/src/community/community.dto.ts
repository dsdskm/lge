import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from "class-validator";
import { commentTargetTypes, type CommentTargetType, type ResourceVisibility } from "@workflow/shared";

const trim = ({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value;

export class PageQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;
}

export class BoardQueryDto extends PageQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  tag?: string;
}

export class CommentTargetDto {
  @IsIn(commentTargetTypes)
  type!: CommentTargetType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  targetId!: string;
}

export class CommentMutationTargetDto extends CommentTargetDto {
  @IsUUID()
  id!: string;
}

export class PostBodyDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(50000)
  body!: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(["public", "private"])
  visibility?: ResourceVisibility;

  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }: { value: unknown }) => Array.isArray(value)
    ? value.map((tag: unknown) => typeof tag === "string" ? tag.trim().replace(/^#+/, "").toLowerCase() : tag) : value)
  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  @Matches(/^[\p{L}\p{N}_-]+$/u, { each: true })
  tags?: string[];

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  attachmentIds?: string[];
}

export class CreatePostDto extends PostBodyDto {
  @IsUUID()
  requestId!: string;
}

export class CommentBodyDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(10000)
  body!: string;
}

export class CreateCommentDto extends CommentBodyDto {
  @IsUUID()
  requestId!: string;

  @IsOptional()
  @IsUUID()
  parentId?: string;
}
