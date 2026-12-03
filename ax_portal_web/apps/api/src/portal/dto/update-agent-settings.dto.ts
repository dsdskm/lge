import { IsIn, IsObject, IsOptional } from "class-validator";

export class UpdateAgentSettingsDto {
  @IsObject()
  settings!: Record<string, unknown>;

  @IsOptional()
  @IsIn(["public", "private"])
  visibility: "public" | "private" = "private";
}
