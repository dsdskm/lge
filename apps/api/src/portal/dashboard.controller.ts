import { Controller, Get } from "@nestjs/common";
import { PortalService } from "./portal.service.js";

@Controller("dashboard")
export class DashboardController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  getDashboard() {
    return this.portal.getDashboard();
  }
}
