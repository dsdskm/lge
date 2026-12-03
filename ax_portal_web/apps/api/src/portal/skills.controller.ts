import { Body, Controller, Delete, Get, Param, Patch, Post, Req, StreamableFile } from "@nestjs/common";
import { CreateSkillDto, UpdateSkillDto } from "./dto/skill.dto.js";
import { PortalService } from "./portal.service.js";
import type { AuthenticatedRequest } from "../auth/auth.guard.js";

@Controller("skills")
export class SkillsController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.portal.listSkills(request.authUser);
  }

  @Post()
  create(@Body() body: CreateSkillDto, @Req() request: AuthenticatedRequest) {
    return this.portal.createSkill(body, request.authUser);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() body: UpdateSkillDto, @Req() request: AuthenticatedRequest) {
    return this.portal.updateSkill(id, body, request.authUser);
  }

  @Delete(":id")
  delete(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.portal.deleteSkill(id, request.authUser);
  }

  @Get(":id/download")
  async download(
    @Param("id") id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const file = await this.portal.downloadSkillPackage(id, request.authUser);
    return new StreamableFile(file.stream, {
      disposition: `attachment; filename="${file.name}"`,
      type: "application/zip",
    });
  }
}
