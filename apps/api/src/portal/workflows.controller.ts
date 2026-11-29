import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from "@nestjs/common";
import { CreateWorkflowDto } from "./dto/create-workflow.dto.js";
import { RunWorkflowDto } from "./dto/run-workflow.dto.js";
import { UpdateWorkflowDefinitionDto } from "./dto/workflow-definition.dto.js";
import { PortalService } from "./portal.service.js";

@Controller("workflows")
export class WorkflowsController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  list() {
    return this.portal.listWorkflows();
  }

  @Post()
  create(@Body() body: CreateWorkflowDto) {
    return this.portal.createWorkflow(body);
  }

  @Patch(":id/definition")
  updateDefinition(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateWorkflowDefinitionDto,
  ) {
    return this.portal.updateWorkflowDefinition(id, body);
  }

  @Delete(":id")
  delete(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.portal.deleteWorkflow(id);
  }

  @Post(":id/runs")
  run(
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: RunWorkflowDto,
  ) {
    return this.portal.runWorkflow(id, body);
  }

  @Get(":id/runs")
  listRuns(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.portal.listWorkflowRuns(id);
  }
}
