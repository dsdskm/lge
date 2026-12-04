import {
  Controller, Get, Header, Headers, HttpException, Param, ParseUUIDPipe, Post, Req, Res,
  StreamableFile, UploadedFile, UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { createReadStream } from "node:fs";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../auth/auth.guard.js";
import type { ToolUpload } from "../portal/tools/tools.service.js";
import { BoardMediaService, MAX_BOARD_UPLOAD_BYTES } from "./board-media.service.js";
import { encodeFilename } from "../portal/core/file-utils.js";

export function mediaRange(value: string, size: number): { start: number; end: number } {
  const invalid = () => new HttpException("요청한 파일 범위를 읽을 수 없습니다.", 416);
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2])) throw invalid();
  const first = match[1] ? Number(match[1]) : null;
  const last = match[2] ? Number(match[2]) : null;
  if ((first !== null && !Number.isSafeInteger(first)) || (last !== null && !Number.isSafeInteger(last))) throw invalid();
  if (first === null && (last === null || last <= 0)) throw invalid();
  const start = first ?? Math.max(0, size - last!);
  const end = first === null || last === null ? size - 1 : Math.min(last, size - 1);
  if (start >= size || start > end) throw invalid();
  return { start, end };
}

@Controller("board/uploads")
export class BoardMediaController {
  constructor(private readonly media: BoardMediaService) {}

  @Post()
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_BOARD_UPLOAD_BYTES, files: 1 } }))
  upload(@UploadedFile() file: ToolUpload | undefined, @Req() request: AuthenticatedRequest) {
    return this.media.upload(file, request.authUser);
  }

  @Get(":id")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async get(
    @Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest,
    @Headers("range") range: string | undefined, @Res({ passthrough: true }) response: Response,
  ) {
    const file = await this.media.getFile(id, request.authUser);
    const name = encodeFilename(file.name);
    const options = { type: file.mediaType, disposition: `inline; filename*=UTF-8''${name}` };
    response.setHeader("Accept-Ranges", "bytes");
    if (range) {
      response.setHeader("Content-Range", `bytes */${file.size}`);
      const { start, end } = mediaRange(range, file.size);
      response.status(206).setHeader("Content-Range", `bytes ${start}-${end}/${file.size}`);
      return new StreamableFile(createReadStream(file.path, { start, end }), { ...options, length: end - start + 1 });
    }
    return new StreamableFile(createReadStream(file.path), { ...options, length: file.size });
  }
}
