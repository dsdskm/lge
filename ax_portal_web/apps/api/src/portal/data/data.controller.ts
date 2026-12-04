import { BadRequestException, Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Patch, Post, Query, Req, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { AuthenticatedRequest } from "../../auth/auth.guard.js";
import { IdempotencyKey } from "../../auth/idempotency-key.decorator.js";
import { CreateDataDto, DataQueryDto, UpdateDataDto } from "./data.dto.js";
import { fileDownload } from "../core/file-utils.js";
import { MAX_TOOL_UPLOAD_BYTES, ToolsService, type ToolUpload } from "../tools/tools.service.js";

function validateDataFields(body: CreateDataDto | UpdateDataDto) {
  if (Object.values(body).some((value) => value === null)) {
    throw new BadRequestException("Data 필드에는 null을 사용할 수 없습니다. 선택 필드는 생략하세요.");
  }
}

@Controller("data")
export class DataController {
  constructor(private readonly tools: ToolsService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query() query: DataQueryDto, @Req() request: AuthenticatedRequest) {
    return this.tools.listTools(request.authUser, "data", query.search, query.tag);
  }

  @Post()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_TOOL_UPLOAD_BYTES, files: 1 } }))
  create(@Body() body: CreateDataDto, @Req() request: AuthenticatedRequest,
    @UploadedFile() file: ToolUpload | undefined, @IdempotencyKey() requestId?: string) {
    validateDataFields(body);
    return this.tools.createTool(body, request.authUser, file, requestId, "data");
  }

  @Patch(":id")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_TOOL_UPLOAD_BYTES, files: 1 } }))
  update(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateDataDto,
    @Req() request: AuthenticatedRequest, @UploadedFile() file?: ToolUpload) {
    validateDataFields(body);
    return this.tools.updateTool(id, body, request.authUser, file, "data");
  }

  @Delete(":id")
  delete(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.tools.deleteTool(id, request.authUser, "data");
  }

  @Get(":id/download")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async download(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return fileDownload(await this.tools.getToolFile(id, request.authUser, "data"));
  }
}
