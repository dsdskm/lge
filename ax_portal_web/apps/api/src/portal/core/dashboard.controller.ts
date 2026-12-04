import { Controller, Get, Req } from "@nestjs/common";
import { PortalService } from "./portal.service.js";
import type { AuthenticatedRequest } from "../../auth/auth.guard.js";

@Controller("dashboard")
export class DashboardController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  getDashboard(@Req() request: AuthenticatedRequest) {
    return this.portal.getDashboard(request.authUser);
  }
}
