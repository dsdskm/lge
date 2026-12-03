import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { PortalService } from "./portal.service.js";
import { HealthController } from "./health.controller.js";
import { DashboardController } from "./dashboard.controller.js";
import {
  AgentGuidanceController,
  AgentsController,
  AgentSettingsController,
} from "./agents.controller.js";
import { SkillsController } from "./skills.controller.js";
import { WorkflowsController } from "./workflows.controller.js";
import { ToolsController } from "./tools.controller.js";
import { ToolsService } from "./tools.service.js";
import { ContentsController } from "./contents.controller.js";
import { ContentsService } from "./contents.service.js";
import { AuthModule } from "../auth/auth.module.js";

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [
    HealthController,
    DashboardController,
    AgentsController,
    AgentSettingsController,
    AgentGuidanceController,
    SkillsController,
    ToolsController,
    ContentsController,
    WorkflowsController,
  ],
  providers: [PortalService, ToolsService, ContentsService],
  exports: [PortalService],
})
export class PortalModule {}
