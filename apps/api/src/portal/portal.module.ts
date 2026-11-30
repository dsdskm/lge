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

@Module({
  imports: [DatabaseModule],
  controllers: [
    HealthController,
    DashboardController,
    AgentsController,
    AgentSettingsController,
    AgentGuidanceController,
    SkillsController,
    WorkflowsController,
  ],
  providers: [PortalService],
  exports: [PortalService],
})
export class PortalModule {}
