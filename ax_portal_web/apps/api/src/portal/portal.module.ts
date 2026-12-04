import { Module } from "@nestjs/common";
import { DatabaseModule } from "../database/database.module.js";
import { PortalService } from "./core/portal.service.js";
import { HealthController } from "./core/health.controller.js";
import { DashboardController } from "./core/dashboard.controller.js";
import {
  AgentGuidanceController,
  AgentsController,
  AgentSettingsController,
} from "./agents/agents.controller.js";
import { SkillsController } from "./skills/skills.controller.js";
import { WorkflowsController } from "./workflows/workflows.controller.js";
import { ToolsController } from "./tools/tools.controller.js";
import { ToolsService } from "./tools/tools.service.js";
import { ContentsController } from "./contents/contents.controller.js";
import { ContentsService } from "./contents/contents.service.js";
import { AuthModule } from "../auth/auth.module.js";
import { WorkspaceController } from "./workspace/workspace.controller.js";
import { LlmRuntimeModule } from "../llm/llm-runtime.module.js";
import { YouTubeController } from "./youtube/youtube.controller.js";
import { YouTubeService } from "./youtube/youtube.service.js";
import { BoardController, ClawController, CommentsController } from "../community/community.controller.js";
import { CommunityService } from "../community/community.service.js";
import { BoardMediaService } from "../community/board-media.service.js";
import { BoardMediaController } from "../community/board-media.controller.js";
import { DataController } from "./data/data.controller.js";
import { PortalChatController } from "./core/portal-chat.controller.js";

@Module({
  imports: [DatabaseModule, AuthModule, LlmRuntimeModule],
  controllers: [
    HealthController,
    DashboardController,
    WorkspaceController,
    AgentsController,
    AgentSettingsController,
    AgentGuidanceController,
    SkillsController,
    ToolsController,
    ContentsController,
    WorkflowsController,
    YouTubeController,
    BoardController,
    CommentsController,
    ClawController,
    BoardMediaController,
    DataController,
    PortalChatController,
  ],
  providers: [PortalService, ToolsService, ContentsService, YouTubeService, CommunityService, BoardMediaService],
  exports: [PortalService],
})
export class PortalModule {}
