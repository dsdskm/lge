import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Req } from "@nestjs/common";
import { CreateWorkflowDto } from "./dto/create-workflow.dto.js";
import { RunWorkflowDto } from "./dto/run-workflow.dto.js";
import { UpdateWorkflowDefinitionDto } from "./dto/workflow-definition.dto.js";
import { PortalService } from "./portal.service.js";
import type { AuthenticatedRequest } from "../auth/auth.guard.js";

@Controller("workflows")
export class WorkflowsController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.portal.listWorkflows(request.authUser);
  }

  @Post()
  create(@Body() body: CreateWorkflowDto, @Req() request: AuthenticatedRequest) {
    return this.portal.createWorkflow(body, request.authUser);
  }

  @Patch(":id/definition")
  updateDefinition(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateWorkflowDefinitionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.portal.updateWorkflowDefinition(id, body, request.authUser);
  }

  @Delete(":id")
  delete(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    return this.portal.deleteWorkflow(id, request.authUser);
  }

  @Post(":id/runs")
  run(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: RunWorkflowDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.portal.runWorkflow(id, body, request.authUser);
  }

  @Get(":id/runs")
  listRuns(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    return this.portal.listWorkflowRuns(id, request.authUser);
  }
}
