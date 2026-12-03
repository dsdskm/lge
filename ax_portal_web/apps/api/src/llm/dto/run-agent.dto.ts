import { IsString, IsNotEmpty, MaxLength } from "class-validator";

export class RunAgentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100000)
  prompt!: string;
}
