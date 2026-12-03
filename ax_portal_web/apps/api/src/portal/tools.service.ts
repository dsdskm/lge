import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "node:crypto";
import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import type { AuthUser, LabTool, ToolSourceType } from "@workflow/shared";
import { DatabaseService } from "../database/database.service.js";
import type { CreateToolDto, UpdateToolDto } from "./dto/tool.dto.js";
import { AccountService } from "../auth/account.service.js";

export const MAX_TOOL_UPLOAD_BYTES = 100 * 1024 * 1024;

export interface ToolUpload {
  originalname: string;
  buffer: Buffer;
  size: number;
}

type ToolRow = Omit<LabTool, "createdAt" | "updatedAt"> & {
  fileKey: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

const TOOL_COLUMNS = `id, name, description, category, source_type AS "sourceType",
  url, file_key AS "fileKey", file_name AS "fileName", file_size AS "fileSize",
  visibility, created_by_id AS "createdById", updated_by_id AS "updatedById",
  created_at AS "createdAt", updated_at AS "updatedAt"`;

function mapTool(row: ToolRow): LabTool {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    category: row.category,
    sourceType: row.sourceType,
    url: row.url,
    fileName: row.fileName,
    fileSize: row.fileSize,
    visibility: row.visibility,
    createdById: row.createdById,
    updatedById: row.updatedById,
    createdAt: row.createdAt instanceof Date
      ? row.createdAt.toISOString()
      : new Date(row.createdAt).toISOString(),
    updatedAt: row.updatedAt instanceof Date
      ? row.updatedAt.toISOString()
      : new Date(row.updatedAt).toISOString(),
  };
}

function normalizeUrl(value: string | undefined): string {
  if (!value) throw new BadRequestException("Tool URL is required.");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new BadRequestException("Tool URL is invalid.");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !url.hostname ||
    url.username ||
    url.password
  ) {
    throw new BadRequestException("Tool URL must be an HTTP(S) URL without credentials.");
  }
  return url.toString();
}

function normalizeFileName(value: string): string {
  const fileName = basename(value.replace(/\\/g, "/"))
    .replace(/[\u0000-\u001f\u007f]/g, "_")
    .trim()
    .slice(0, 255);
  return fileName || "download";
}

function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

@Injectable()
export class ToolsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
    private readonly accounts: AccountService,
  ) {}

  async listTools(actor: AuthUser): Promise<LabTool[]> {
    const result = await this.database.query<ToolRow>(
      `SELECT ${TOOL_COLUMNS}
       FROM tools
       WHERE visibility = 'public' OR created_by_id = $1
       ORDER BY category NULLS LAST, name, created_at`,
      [actor.id],
    );
    return result.rows.map(mapTool);
  }

  async createTool(
    input: CreateToolDto,
    actor: AuthUser,
    file?: ToolUpload,
  ): Promise<LabTool> {
    const name = input.name.trim();
    const description = input.description?.trim() ?? "";
    const category = input.category?.trim() || null;
    const id = randomUUID();
    let url: string | null = null;
    let fileKey: string | null = null;
    let fileName: string | null = null;
    let fileSize: number | null = null;

    if (input.sourceType === "url") {
      if (file) throw new BadRequestException("URL Tools cannot include an uploaded file.");
      url = normalizeUrl(input.url);
    } else if (input.sourceType === "file") {
      if (input.url) throw new BadRequestException("File Tools cannot include a URL.");
      if (!file) throw new BadRequestException("A file is required for this Tool.");
      const savedFile = await this.saveFile(file);
      fileKey = savedFile.key;
      fileName = savedFile.name;
      fileSize = savedFile.size;
    } else {
      throw new BadRequestException("Tool source type is invalid.");
    }

    try {
      const result = await this.database.query<ToolRow>(
        `INSERT INTO tools
          (id, name, description, category, source_type, url, file_key, file_name, file_size,
           visibility, created_by_id, updated_by_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)
         RETURNING ${TOOL_COLUMNS}`,
        [id, name, description, category, input.sourceType, url, fileKey, fileName, fileSize, input.visibility, actor.id],
      );
      const created = mapTool(result.rows[0]!);
      await this.accounts.audit(actor, "tool", id, "create", created);
      return created;
    } catch (error) {
      if (fileKey) {
        try {
          await this.removeFile(fileKey);
        } catch (cleanupError) {
          throw new AggregateError(
            [error, cleanupError],
            "Tool creation failed and its uploaded file could not be cleaned up.",
          );
        }
      }
      throw error;
    }
  }

  async updateTool(
    id: string,
    input: UpdateToolDto,
    actor: AuthUser,
    file?: ToolUpload,
  ): Promise<LabTool> {
    const current = await this.getToolRow(id);
    this.accounts.assertOwner(actor, current, "Tool");
    const sourceType: ToolSourceType = input.sourceType ?? current.sourceType;
    const name = input.name?.trim() ?? current.name;
    const description = input.description?.trim() ?? current.description;
    const category =
      input.category === undefined ? current.category : input.category.trim() || null;
    let url: string | null = null;
    let fileKey: string | null = null;
    let fileName: string | null = null;
    let fileSize: number | null = null;

    if (sourceType === "url") {
      if (file) throw new BadRequestException("URL Tools cannot include an uploaded file.");
      url = normalizeUrl(input.url ?? current.url ?? undefined);
    } else {
      if (input.url) throw new BadRequestException("File Tools cannot include a URL.");
      if (file) {
        const savedFile = await this.saveFile(file);
        fileKey = savedFile.key;
        fileName = savedFile.name;
        fileSize = savedFile.size;
      } else if (current.sourceType === "file") {
        fileKey = current.fileKey;
        fileName = current.fileName;
        fileSize = current.fileSize;
      } else {
        throw new BadRequestException("A file is required when changing a URL Tool to a file.");
      }
    }

    let updated: LabTool;
    try {
      const result = await this.database.query<ToolRow>(
        `UPDATE tools
         SET name = $2, description = $3, category = $4, source_type = $5,
             url = $6, file_key = $7, file_name = $8, file_size = $9,
             visibility = $10, updated_by_id = $11, updated_at = NOW()
         WHERE id = $1
         RETURNING ${TOOL_COLUMNS}`,
        [id, name, description, category, sourceType, url, fileKey, fileName, fileSize, input.visibility ?? current.visibility, actor.id],
      );
      if (result.rowCount === 0) throw new NotFoundException("Tool not found.");
      updated = mapTool(result.rows[0]!);
    } catch (error) {
      if (file && fileKey && fileKey !== current.fileKey) {
        try {
          await this.removeFile(fileKey);
        } catch (cleanupError) {
          throw new AggregateError(
            [error, cleanupError],
            "Tool update failed and its uploaded file could not be cleaned up.",
          );
        }
      }
      throw error;
    }
    if (current.fileKey && current.fileKey !== fileKey) {
      await this.removeFile(current.fileKey);
    }
    await this.accounts.audit(actor, "tool", id, "update", updated);
    return updated;
  }

  async deleteTool(id: string, actor: AuthUser): Promise<{ deleted: true }> {
    const current = await this.getToolRow(id);
    this.accounts.assertOwner(actor, current, "Tool");
    const result = await this.database.query(
      "DELETE FROM tools WHERE id = $1",
      [id],
    );
    if (result.rowCount === 0) throw new NotFoundException("Tool not found.");
    if (current.fileKey) await this.removeFile(current.fileKey);
    await this.accounts.audit(actor, "tool", id, "delete", mapTool(current));
    return { deleted: true };
  }

  async getToolFile(
    id: string,
    actor: AuthUser,
  ): Promise<{ path: string; name: string; size: number }> {
    const tool = await this.getToolRow(id);
    if (!this.accounts.canRead(actor, tool)) {
      throw new NotFoundException("Tool not found.");
    }
    if (tool.sourceType !== "file" || !tool.fileKey || !tool.fileName) {
      throw new NotFoundException("Tool file not found.");
    }
    const path = this.getFilePath(tool.fileKey);
    try {
      const fileStats = await stat(path);
      return { path, name: tool.fileName, size: fileStats.size };
    } catch (error) {
      if (hasErrorCode(error, "ENOENT")) {
        throw new NotFoundException("Tool file is missing from storage.");
      }
      throw error;
    }
  }

  private async getToolRow(id: string): Promise<ToolRow> {
    const result = await this.database.query<ToolRow>(
      `SELECT ${TOOL_COLUMNS} FROM tools WHERE id = $1`,
      [id],
    );
    if (result.rowCount === 0) throw new NotFoundException("Tool not found.");
    return result.rows[0]!;
  }

  private async saveFile(file: ToolUpload): Promise<{ key: string; name: string; size: number }> {
    if (file.size > MAX_TOOL_UPLOAD_BYTES) {
      throw new BadRequestException("Tool file uploads are limited to 100 MB.");
    }
    const key = randomUUID();
    await mkdir(this.storageDirectory, { recursive: true });
    await writeFile(this.getFilePath(key), file.buffer, { flag: "wx" });
    return { key, name: normalizeFileName(file.originalname), size: file.size };
  }

  private async removeFile(key: string): Promise<void> {
    try {
      await unlink(this.getFilePath(key));
    } catch (error) {
      if (!hasErrorCode(error, "ENOENT")) throw error;
    }
  }

  private get storageDirectory(): string {
    return resolve(
      this.config.get<string>("TOOLS_STORAGE_DIR") ??
        resolve(process.cwd(), ".data", "tools"),
    );
  }

  private getFilePath(key: string): string {
    return join(this.storageDirectory, key);
  }
}
