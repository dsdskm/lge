import { Controller, Get } from "@nestjs/common";
import { PortalService } from "./portal.service.js";
import { Public } from "../../auth/public.decorator.js";

@Public()
@Controller("health")
export class HealthController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  health() {
    return this.portal.health();
  }
}
