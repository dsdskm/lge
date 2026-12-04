import { Body, Controller, Delete, Get, Post, Req } from "@nestjs/common";
import { Param } from "@nestjs/common";
import { AzureOpenAIService } from "./azure-openai.service.js";
import { RunRequestDto } from "./dto/llm-run.dto.js";
import { LLM_MODEL_OPTIONS } from "./llm.constants.js";
import { ClaudeCliService } from "./claude-cli.service.js";
import { LlmRunService } from "./llm-run.service.js";
import type { AuthenticatedRequest } from "../auth/auth.guard.js";
import { PortalService } from "../portal/core/portal.service.js";
import { RunAgentDto } from "./dto/run-agent.dto.js";

@Controller("llm")
export class LlmController {
  constructor(
    private readonly azure: AzureOpenAIService,
    private readonly claude: ClaudeCliService,
    private readonly runner: LlmRunService,
    private readonly portal: PortalService,
  ) {}

  @Get("status")
  async status(@Req() request: AuthenticatedRequest) {
    const azure = this.azure.status();
    return {
      defaultModel: azure.defaultModel,
      endpoint: azure.endpoint,
      models: LLM_MODEL_OPTIONS,
      providers: {
        azure: { configured: azure.configured },
        claudeCli: await this.claude.status(request.authUser.id),
      },
    };
  }

  @Post("claude/auth")
  startClaudeAuth(@Req() request: AuthenticatedRequest) {
    return this.claude.startAuthentication(request.authUser.id);
  }

  @Delete("claude/auth")
  async disconnectClaude(@Req() request: AuthenticatedRequest) {
    await this.claude.disconnect(request.authUser.id);
    return { disconnected: true };
  }

  @Post("run")
  async run(@Body() body: RunRequestDto, @Req() request: AuthenticatedRequest) {
    const skills = await this.portal.listSkills(request.authUser);
    return this.runner.run(body, request.authUser, skills);
  }

  @Post("agents/:id/run")
  async runAgent(
    @Param("id") id: string,
    @Body() body: RunAgentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const agent = await this.portal.getPromptAgent(id, request.authUser);
    const allSkills = await this.portal.listSkills(request.authUser);
    return this.runner.runAgent(agent, body.prompt, request.authUser, allSkills);
  }
}
