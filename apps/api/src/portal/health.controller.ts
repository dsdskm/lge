import { Controller, Get } from "@nestjs/common";
import { PortalService } from "./portal.service.js";

@Controller("health")
export class HealthController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  health() {
    return this.portal.health();
  }
}
