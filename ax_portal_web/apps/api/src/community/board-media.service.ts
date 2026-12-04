import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "node:crypto";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { AuthUser, BoardAttachment } from "@workflow/shared";
import type { PoolClient } from "pg";
import { DatabaseService } from "../database/database.service.js";
import { normalizeFileName } from "../portal/core/file-utils.js";
import type { ToolUpload } from "../portal/tools/tools.service.js";

export const MAX_BOARD_UPLOAD_BYTES = 100 * 1024 * 1024;
const IMAGE_LIMIT = 10 * 1024 * 1024;
type Reader = Pick<PoolClient, "query">;
type MediaRow = { id: string; name: string; mediaType: string; size: number };
const columns = 'a.id, a.name, a.media_type AS "mediaType", a.size';
const view = (row: MediaRow): BoardAttachment => ({ ...row, url: `/api/board/uploads/${row.id}` });

function mediaType(buffer: Buffer): string {
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (buffer.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return "image/jpeg";
  if (["GIF87a", "GIF89a"].includes(buffer.toString("ascii", 0, 6))) return "image/gif";
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (buffer.toString("ascii", 4, 8) === "ftyp" &&
      ["isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "dash", "M4V "].includes(buffer.toString("ascii", 8, 12))) return "video/mp4";
  if (buffer.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163])) &&
      buffer.subarray(0, 4096).includes(Buffer.from("webm"))) return "video/webm";
  throw new BadRequestException("JPG, PNG, GIF, WebP 이미지와 MP4, WebM 영상만 업로드할 수 있습니다.");
}

@Injectable()
export class BoardMediaService {
  constructor(private readonly database: DatabaseService, private readonly config: ConfigService) {}

  private get directory() {
    return resolve(this.config.get<string>("BOARD_STORAGE_DIR") || resolve(process.cwd(), ".data", "board-uploads"));
  }

  async upload(file: ToolUpload | undefined, actor: AuthUser): Promise<BoardAttachment> {
    if (!file) throw new BadRequestException("업로드할 파일을 선택하세요.");
    const type = mediaType(file.buffer);
    const size = file.buffer.length;
    if (size > (type.startsWith("image/") ? IMAGE_LIMIT : MAX_BOARD_UPLOAD_BYTES)) {
      throw new BadRequestException("이미지는 10MB, 영상은 100MB 이하여야 합니다.");
    }
    await this.cleanExpired();
    const id = randomUUID();
    await mkdir(this.directory, { recursive: true });
    const path = join(this.directory, id);
    await writeFile(path, file.buffer, { flag: "wx" });
    const name = normalizeFileName(file.originalname);
    try {
      await this.database.query(
        `INSERT INTO board_attachments(id,created_by_id,name,media_type,size) VALUES ($1,$2,$3,$4,$5)`,
        [id, actor.id, name, type, size],
      );
    } catch (error) {
      try { await rm(path, { force: true }); }
      catch (cleanupError) { throw new AggregateError([error, cleanupError], "첨부파일 저장 실패 후 파일 정리에도 실패했습니다."); }
      throw error;
    }
    return view({ id, name, mediaType: type, size });
  }

  async list(postId: string, client: Reader = this.database): Promise<BoardAttachment[]> {
    const { rows } = await client.query<MediaRow>(
      `SELECT ${columns} FROM board_attachments a WHERE post_id=$1 ORDER BY created_at, id`, [postId],
    );
    return rows.map(view);
  }

  async replace(postId: string, ids: string[], actor: AuthUser, client: Reader) {
    const { rows } = await client.query<{ id: string; postId: string | null; owner: string }>(
      `SELECT id,post_id AS "postId",created_by_id AS owner FROM board_attachments
       WHERE id=ANY($1::uuid[]) AND (expires_at IS NULL OR expires_at>NOW()) FOR UPDATE`, [ids],
    );
    if (rows.length !== ids.length || rows.some((row) => row.owner !== actor.id || (row.postId !== null && row.postId !== postId))) {
      throw new BadRequestException("첨부파일이 없거나 이 게시글에 첨부할 수 없는 파일입니다.");
    }
    await client.query(
      `UPDATE board_attachments SET post_id=NULL, expires_at=NOW()+INTERVAL '24 hours'
       WHERE post_id=$1 AND NOT (id=ANY($2::uuid[]))`, [postId, ids],
    );
    await client.query("UPDATE board_attachments SET post_id=$1,expires_at=NULL WHERE id=ANY($2::uuid[])", [postId, ids]);
  }

  async getFile(id: string, actor: AuthUser) {
    const { rows } = await this.database.query<MediaRow>(
      `SELECT ${columns} FROM board_attachments a LEFT JOIN board_posts p ON p.id=a.post_id
       WHERE a.id=$1 AND (
         (a.post_id IS NULL AND a.created_by_id=$2 AND a.expires_at>NOW()) OR
         (p.deleted_at IS NULL AND (p.visibility='public' OR p.created_by_id=$2 OR $3::boolean))
       )`, [id, actor.id, actor.role === "master"],
    );
    const row = rows[0];
    if (!row) throw new NotFoundException("첨부파일을 찾을 수 없습니다.");
    const path = join(this.directory, id);
    try {
      const info = await stat(path);
      if (!info.isFile() || info.size !== row.size) throw new Error("첨부파일의 저장 상태가 올바르지 않습니다.");
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") {
        throw new NotFoundException("첨부파일이 저장소에 없습니다.");
      }
      throw error;
    }
    return { ...row, path };
  }

  private async cleanExpired() {
    const client = await this.database.connect();
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<{ id: string }>(
        "SELECT id FROM board_attachments WHERE expires_at<NOW() ORDER BY expires_at LIMIT 20 FOR UPDATE SKIP LOCKED",
      );
      for (const row of rows) await rm(join(this.directory, row.id), { force: true });
      if (rows.length) await client.query("DELETE FROM board_attachments WHERE id=ANY($1::uuid[])", [rows.map((row) => row.id)]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }
}
