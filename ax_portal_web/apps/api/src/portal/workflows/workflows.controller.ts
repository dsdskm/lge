import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Req } from "@nestjs/common";
import { IdempotencyKey } from "../../auth/idempotency-key.decorator.js";
import { CreateWorkflowDto } from "./create-workflow.dto.js";
import { RunWorkflowDto } from "./run-workflow.dto.js";
import { UpdateWorkflowDefinitionDto } from "./workflow-definition.dto.js";
import { PortalService } from "../core/portal.service.js";
import type { AuthenticatedRequest } from "../../auth/auth.guard.js";

@Controller("workflows")
export class WorkflowsController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.portal.listWorkflows(request.authUser);
  }

  @Post()
  create(@Body() body: CreateWorkflowDto, @Req() request: AuthenticatedRequest,
    @IdempotencyKey() requestId?: string) {
    return this.portal.createWorkflow(body, request.authUser, requestId);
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
    if (body.input !== undefined && (body.requirements !== undefined || body.scenario !== undefined)) {
      throw new BadRequestException("Use either input or the legacy requirements/scenario fields, not both.");
    }
    return this.portal.runWorkflow(
      id,
      body.input ?? { requirements: body.requirements, scenario: body.scenario },
      request.authUser,
    );
  }

  @Get(":id/runs")
  listRuns(@Param("id", new ParseUUIDPipe()) id: string, @Req() request: AuthenticatedRequest) {
    return this.portal.listWorkflowRuns(id, request.authUser);
  }
}
