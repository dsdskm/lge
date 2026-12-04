import { Controller, Get, Req } from "@nestjs/common";
import type { WorkspaceData, WorkspaceItem } from "@workflow/shared";
import type { AuthenticatedRequest } from "../../auth/auth.guard.js";
import { PortalService } from "../core/portal.service.js";
import { ToolsService } from "../tools/tools.service.js";

@Controller("workspace")
export class WorkspaceController {
  constructor(
    private readonly portal: PortalService,
    private readonly tools: ToolsService,
  ) {}

  @Get()
  async getWorkspace(
    @Req() request: Pick<AuthenticatedRequest, "authUser">,
  ): Promise<WorkspaceData> {
    const actor = request.authUser;
    const [workflows, agents, skills, tools] = await Promise.all([
      this.portal.listWorkflows(actor),
      this.portal.listAgents(actor),
      this.portal.listSkills(actor),
      this.tools.listTools(actor),
    ]);
    const ownedItems = (
      items: Array<WorkspaceItem & { createdById?: string | null }>,
    ): WorkspaceItem[] =>
      items
        .filter((item) => item.createdById === actor.id)
        .map(({ id, name, description, visibility }) => ({
          id, name, description, visibility,
        }));

    return {
      workflows: ownedItems(workflows),
      agents: ownedItems(agents),
      skills: ownedItems(skills),
      tools: ownedItems(tools),
    };
  }
}
