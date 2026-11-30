import { Body, Controller, Get, Post } from "@nestjs/common";
import { AzureOpenAIService } from "./azure-openai.service.js";
import { RunRequestDto } from "./dto/llm-run.dto.js";
import { LlmRunService } from "./llm-run.service.js";

@Controller("llm")
export class LlmController {
  constructor(
    private readonly azure: AzureOpenAIService,
    private readonly runner: LlmRunService,
  ) {}

  @Get("status")
  status() {
    return this.azure.status();
  }

  @Post("run")
  run(@Body() body: RunRequestDto) {
    return this.runner.run(body);
  }
}
