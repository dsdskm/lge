import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { AzureOpenAIService } from "./azure-openai.service.js";
import { ClaudeCliService } from "./claude-cli.service.js";
import { LlmRunService } from "./llm-run.service.js";

@Module({
  imports: [AuthModule],
  providers: [AzureOpenAIService, ClaudeCliService, LlmRunService],
  exports: [AzureOpenAIService, ClaudeCliService, LlmRunService],
})
export class LlmRuntimeModule {}
