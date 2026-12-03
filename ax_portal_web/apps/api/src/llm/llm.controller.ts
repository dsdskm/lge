import { Body, Controller, Get, Post, Req } from "@nestjs/common";
import { Param } from "@nestjs/common";
import { AzureOpenAIService } from "./azure-openai.service.js";
import { RunRequestDto } from "./dto/llm-run.dto.js";
import { LLM_MODEL_OPTIONS } from "./llm.constants.js";
import { ClaudeCliService } from "./claude-cli.service.js";
import { LlmRunService } from "./llm-run.service.js";
import type { AuthenticatedRequest } from "../auth/auth.guard.js";
import { PortalService } from "../portal/portal.service.js";
import { RunAgentDto } from "./dto/run-agent.dto.js";
import type { LlmModel } from "./llm.constants.js";

@Controller("llm")
export class LlmController {
  constructor(
    private readonly azure: AzureOpenAIService,
    private readonly claude: ClaudeCliService,
    private readonly runner: LlmRunService,
    private readonly portal: PortalService,
  ) {}

  @Get("status")
  async status() {
    const azure = this.azure.status();
    return {
      defaultModel: azure.defaultModel,
      endpoint: azure.endpoint,
      models: LLM_MODEL_OPTIONS,
      providers: {
        azure: { configured: azure.configured },
        claudeCli: await this.claude.status(),
      },
    };
  }

  @Post("run")
  run(@Body() body: RunRequestDto, @Req() request: AuthenticatedRequest) {
    return this.runner.run(body, request.authUser);
  }

  @Post("agents/:id/run")
  async runAgent(
    @Param("id") id: string,
    @Body() body: RunAgentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const agent = await this.portal.getPromptAgent(id, request.authUser);
    const attachmentContext = (agent.attachments ?? [])
      .map(
        (item) =>
          `--- ${item.name} ---\n${Buffer.from(item.content, "base64").toString("utf8")}`,
      )
      .join("\n\n");
    const allSkills = await this.portal.listSkills(request.authUser);
    const selectedDocuments = allSkills.filter(
      (skill) =>
        skill.kind === "document" && agent.skillIds?.includes(skill.id),
    );
    const documentContext = selectedDocuments
      .map((skill) => {
        const files = (skill.attachments ?? [])
          .map(
            (item) =>
              `--- ${item.name} ---\n${Buffer.from(item.content, "base64").toString("utf8")}`,
          )
          .join("\n\n");
        return `--- SKILL: ${skill.name} ---\n${skill.markdown ?? ""}\n${files}`;
      })
      .join("\n\n");
    const callableSkillIds = (agent.skillIds ?? []).filter((id) =>
      allSkills.some((skill) => skill.id === id && skill.kind === "rest"),
    );
    return this.runner.run(
      {
        model: agent.model as LlmModel | undefined,
        system: [
          agent.systemPrompt,
          agent.guidance,
          documentContext,
          attachmentContext,
        ]
          .filter(Boolean)
          .join("\n\n"),
        user: body.prompt,
        skillIds: callableSkillIds,
      },
      request.authUser,
    );
  }
}
