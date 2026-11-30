import { Module } from "@nestjs/common";
import { PortalModule } from "../portal/portal.module.js";
import { AzureOpenAIService } from "./azure-openai.service.js";
import { LlmController } from "./llm.controller.js";
import { LlmRunService } from "./llm-run.service.js";

@Module({
  imports: [PortalModule],
  controllers: [LlmController],
  providers: [AzureOpenAIService, LlmRunService],
  exports: [AzureOpenAIService],
})
export class LlmModule {}
