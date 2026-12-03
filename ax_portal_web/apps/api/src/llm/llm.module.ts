import { Module } from "@nestjs/common";
import { PortalModule } from "../portal/portal.module.js";
import { AzureOpenAIService } from "./azure-openai.service.js";
import { ClaudeCliService } from "./claude-cli.service.js";
import { LlmController } from "./llm.controller.js";
import { LlmRunService } from "./llm-run.service.js";
import { AuthModule } from "../auth/auth.module.js";

@Module({
  imports: [PortalModule, AuthModule],
  controllers: [LlmController],
  providers: [AzureOpenAIService, ClaudeCliService, LlmRunService],
  exports: [AzureOpenAIService],
})
export class LlmModule {}
