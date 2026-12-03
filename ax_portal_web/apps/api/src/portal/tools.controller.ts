import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { createReadStream } from "node:fs";
import { MAX_TOOL_UPLOAD_BYTES, ToolsService } from "./tools.service.js";
import type { ToolUpload } from "./tools.service.js";
import { CreateToolDto, UpdateToolDto } from "./dto/tool.dto.js";
import type { AuthenticatedRequest } from "../auth/auth.guard.js";

function encodeFilename(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

@Controller("tools")
export class ToolsController {
  constructor(private readonly tools: ToolsService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.tools.listTools(request.authUser);
  }

  @Post()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_TOOL_UPLOAD_BYTES } }))
  create(
    @Body() body: CreateToolDto,
    @Req() request: AuthenticatedRequest,
    @UploadedFile() file?: ToolUpload,
  ) {
    return this.tools.createTool(body, request.authUser, file);
  }

  @Patch(":id")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_TOOL_UPLOAD_BYTES } }))
  update(
    @Param("id") id: string,
    @Body() body: UpdateToolDto,
    @Req() request: AuthenticatedRequest,
    @UploadedFile() file?: ToolUpload,
  ) {
    return this.tools.updateTool(id, body, request.authUser, file);
  }

  @Get(":id/download")
  async download(
    @Param("id") id: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<StreamableFile> {
    const file = await this.tools.getToolFile(id, request.authUser);
    const fallbackName = file.name
      .replace(/[^\x20-\x7e]|["\\;]/g, "_")
      .slice(0, 150) || "download";
    return new StreamableFile(createReadStream(file.path), {
      type: "application/octet-stream",
      disposition: `attachment; filename="${fallbackName}"; filename*=UTF-8''${encodeFilename(file.name)}`,
      length: file.size,
    });
  }

  @Delete(":id")
  delete(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.tools.deleteTool(id, request.authUser);
  }
}
