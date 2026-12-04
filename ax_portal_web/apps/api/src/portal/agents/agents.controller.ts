import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Req } from "@nestjs/common";
import { IdempotencyKey } from "../../auth/idempotency-key.decorator.js";
import { CreateAgentDto } from "./create-agent.dto.js";
import { UpdateAgentDto } from "./update-agent.dto.js";
import { UpdateAgentSettingsDto } from "./update-agent-settings.dto.js";
import { PortalService } from "../core/portal.service.js";
import type { AuthenticatedRequest } from "../../auth/auth.guard.js";
import { TestRestAgentDto } from "./test-rest-agent.dto.js";

@Controller("agents")
export class AgentsController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.portal.listAgents(request.authUser);
  }

  @Post()
  create(@Body() body: CreateAgentDto, @Req() request: AuthenticatedRequest,
    @IdempotencyKey() requestId?: string) {
    return this.portal.createAgent(body, request.authUser, requestId);
  }

  @Post("test-rest")
  testRest(@Body() body: TestRestAgentDto) {
    return this.portal.testRestAgent(body);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() body: UpdateAgentDto, @Req() request: AuthenticatedRequest) {
    return this.portal.updateAgent(id, body, request.authUser);
  }

  @Delete(":id")
  delete(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.portal.deleteAgent(id, request.authUser);
  }
}

@Controller("agent-settings")
export class AgentSettingsController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.portal.getAgentSettings(request.authUser);
  }

  @Put(":id")
  update(@Param("id") id: string, @Body() body: UpdateAgentSettingsDto, @Req() request: AuthenticatedRequest) {
    return this.portal.updateAgentSettings(
      id,
      body.settings,
      request.authUser,
      body.visibility,
    );
  }
}

@Controller("agent-guidance")
export class AgentGuidanceController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  get(@Req() request: AuthenticatedRequest) {
    return this.portal.getCommonAgentGuidance(request.authUser);
  }

  @Put()
  update(@Body() body: { guidance: unknown; visibility?: "public" | "private" }, @Req() request: AuthenticatedRequest) {
    return this.portal.updateCommonAgentGuidance(
      body.guidance,
      request.authUser,
      body.visibility,
    );
  }
}
