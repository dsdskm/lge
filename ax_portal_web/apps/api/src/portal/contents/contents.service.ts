import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { AuthUser, PortalContent } from "@workflow/shared";
import { DatabaseService } from "../../database/database.service.js";
import type { CreateContentDto, UpdateContentDto } from "./content.dto.js";
import { AccountService } from "../../auth/account.service.js";

type ContentRow = Omit<PortalContent, "publishedAt" | "createdAt" | "updatedAt"> & {
  publishedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

const CONTENT_COLUMNS = `id, kind, status, title, summary, body, url, author, category,
  visibility, created_by_id AS "createdById", updated_by_id AS "updatedById",
  published_at AS "publishedAt", created_at AS "createdAt", updated_at AS "updatedAt"`;

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapContent(row: ContentRow): PortalContent {
  return {
    ...row,
    publishedAt: row.publishedAt ? iso(row.publishedAt) : null,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function normalizeUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) {
      throw new Error("invalid protocol");
    }
    return parsed.toString();
  } catch {
    throw new BadRequestException("Content URL must be an HTTP(S) URL.");
  }
}

@Injectable()
export class ContentsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly accounts: AccountService,
  ) {}

  async listContents(actor: AuthUser): Promise<PortalContent[]> {
    const result = await this.database.query<ContentRow>(
      `SELECT ${CONTENT_COLUMNS}
       FROM contents
       WHERE visibility = 'public' OR created_by_id = $1
       ORDER BY
         CASE WHEN status = 'published' THEN 0 ELSE 1 END,
         published_at DESC NULLS LAST,
         updated_at DESC`,
      [actor.id],
    );
    return result.rows.map(mapContent);
  }

  async createContent(input: CreateContentDto, actor: AuthUser): Promise<PortalContent> {
    const url = normalizeUrl(input.url);
    this.assertLinkedKindUrl(input.kind, url);
    const publishedAt = input.status === "published" ? new Date() : null;
    const result = await this.database.query<ContentRow>(
      `INSERT INTO contents
        (id, kind, status, title, summary, body, url, author, category, published_at,
         visibility, created_by_id, updated_by_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)
       RETURNING ${CONTENT_COLUMNS}`,
      [
        randomUUID(),
        input.kind,
        input.status,
        input.title,
        input.summary,
        input.body,
        url,
        input.author,
        input.category?.trim() || null,
        publishedAt,
        input.visibility,
        actor.id,
      ],
    );
    const created = mapContent(result.rows[0]!);
    await this.accounts.audit(actor, "content", created.id, "create", created);
    return created;
  }

  async updateContent(
    id: string,
    input: UpdateContentDto,
    actor: AuthUser,
  ): Promise<PortalContent> {
    const current = await this.getContentRow(id);
    this.accounts.assertOwner(actor, current, "Content");
    const kind = input.kind ?? current.kind;
    const status = input.status ?? current.status;
    const url =
      input.url === undefined ? current.url : normalizeUrl(input.url);
    this.assertLinkedKindUrl(kind, url);
    const publishedAt =
      status === "published"
        ? current.publishedAt ?? new Date()
        : null;
    const result = await this.database.query<ContentRow>(
      `UPDATE contents
       SET kind = $2, status = $3, title = $4, summary = $5, body = $6,
           url = $7, author = $8, category = $9, published_at = $10,
           visibility = $11, updated_by_id = $12,
           updated_at = NOW()
       WHERE id = $1
       RETURNING ${CONTENT_COLUMNS}`,
      [
        id,
        kind,
        status,
        input.title ?? current.title,
        input.summary ?? current.summary,
        input.body ?? current.body,
        url,
        input.author ?? current.author,
        input.category === undefined ? current.category : input.category.trim() || null,
        publishedAt,
        input.visibility ?? current.visibility,
        actor.id,
      ],
    );
    if (result.rowCount === 0) throw new NotFoundException("Content not found.");
    const updated = mapContent(result.rows[0]!);
    await this.accounts.audit(actor, "content", id, "update", updated);
    return updated;
  }

  async deleteContent(id: string, actor: AuthUser): Promise<{ deleted: true }> {
    const current = await this.getContentRow(id);
    this.accounts.assertOwner(actor, current, "Content");
    const result = await this.database.query("DELETE FROM contents WHERE id = $1", [id]);
    if (result.rowCount === 0) throw new NotFoundException("Content not found.");
    await this.accounts.audit(actor, "content", id, "delete", current);
    return { deleted: true };
  }

  private async getContentRow(id: string): Promise<ContentRow> {
    const result = await this.database.query<ContentRow>(
      `SELECT ${CONTENT_COLUMNS} FROM contents WHERE id = $1`,
      [id],
    );
    if (result.rowCount === 0) throw new NotFoundException("Content not found.");
    return result.rows[0]!;
  }

  private assertLinkedKindUrl(
    kind: ContentRow["kind"],
    url: string | null,
  ): void {
    if ((kind === "resource" || kind === "video") && !url) {
      throw new BadRequestException(`${kind === "resource" ? "Resource" : "Video"} URL is required.`);
    }
  }
}
