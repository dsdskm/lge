import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, ValidateIf } from "class-validator";
import type { AccountRole } from "@workflow/shared";

export class UpdateAccountDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsIn(["master", "user"])
  role?: AccountRole;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateMenuDto {
  @IsBoolean()
  visible!: boolean;
}

export class UpdateChatSettingsDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  searchCatalog?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  welcomeMessage?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16000)
  systemInstructions?: string;

  @IsOptional()
  @IsIn(["auto", "claude", "azure"])
  modelPreference?: "auto" | "claude" | "azure";
}
