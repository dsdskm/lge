import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { CreateSkillDto, UpdateSkillDto } from "./dto/skill.dto.js";
import { PortalService } from "./portal.service.js";

@Controller("skills")
export class SkillsController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  list() {
    return this.portal.listSkills();
  }

  @Post()
  create(@Body() body: CreateSkillDto) {
    return this.portal.createSkill(body);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() body: UpdateSkillDto) {
    return this.portal.updateSkill(id, body);
  }

  @Delete(":id")
  delete(@Param("id") id: string) {
    return this.portal.deleteSkill(id);
  }
}
