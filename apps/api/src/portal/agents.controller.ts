import { Body, Controller, Delete, Get, Param, Patch, Post, Put } from "@nestjs/common";
import { CreateAgentDto } from "./dto/create-agent.dto.js";
import { UpdateAgentDto } from "./dto/update-agent.dto.js";
import { UpdateAgentSettingsDto } from "./dto/update-agent-settings.dto.js";
import { PortalService } from "./portal.service.js";

@Controller("agents")
export class AgentsController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  list() {
    return this.portal.listAgents();
  }

  @Post()
  create(@Body() body: CreateAgentDto) {
    return this.portal.createAgent(body);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() body: UpdateAgentDto) {
    return this.portal.updateAgent(id, body);
  }

  @Delete(":id")
  delete(@Param("id") id: string) {
    return this.portal.deleteAgent(id);
  }
}

@Controller("agent-settings")
export class AgentSettingsController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  list() {
    return this.portal.getAgentSettings();
  }

  @Put(":id")
  update(@Param("id") id: string, @Body() body: UpdateAgentSettingsDto) {
    return this.portal.updateAgentSettings(id, body.settings);
  }
}

@Controller("agent-guidance")
export class AgentGuidanceController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  get() {
    return this.portal.getCommonAgentGuidance();
  }

  @Put()
  update(@Body() body: { guidance: unknown }) {
    return this.portal.updateCommonAgentGuidance(body.guidance);
  }
}
