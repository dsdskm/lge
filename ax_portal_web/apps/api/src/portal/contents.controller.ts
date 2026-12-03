import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from "@nestjs/common";
import { ContentsService } from "./contents.service.js";
import { CreateContentDto, UpdateContentDto } from "./dto/content.dto.js";
import type { AuthenticatedRequest } from "../auth/auth.guard.js";

@Controller("contents")
export class ContentsController {
  constructor(private readonly contents: ContentsService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.contents.listContents(request.authUser);
  }

  @Post()
  create(@Body() body: CreateContentDto, @Req() request: AuthenticatedRequest) {
    return this.contents.createContent(body, request.authUser);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() body: UpdateContentDto, @Req() request: AuthenticatedRequest) {
    return this.contents.updateContent(id, body, request.authUser);
  }

  @Delete(":id")
  delete(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.contents.deleteContent(id, request.authUser);
  }
}
