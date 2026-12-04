import { Module } from "@nestjs/common";
import { PortalModule } from "../portal/portal.module.js";
import { LlmController } from "./llm.controller.js";
import { LlmRuntimeModule } from "./llm-runtime.module.js";

@Module({
  imports: [PortalModule, LlmRuntimeModule],
  controllers: [LlmController],
  exports: [LlmRuntimeModule],
})
export class LlmModule {}
