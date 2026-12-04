import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { AuthUser, BoardAttachment, BoardPost, BoardPostSummary, CommentTargetType, PageResult, ResourceComment } from "@workflow/shared";
import type { PoolClient } from "pg";
import { AccountService } from "../auth/account.service.js";
import { ClawService } from "../auth/claw.service.js";
import { DatabaseService } from "../database/database.service.js";
import type { BoardQueryDto, CreateCommentDto, CreatePostDto, PostBodyDto } from "./community.dto.js";
import { BoardMediaService } from "./board-media.service.js";

type Reader = Pick<PoolClient, "query">;
type Dates = { createdAt: Date; updatedAt: Date; deletedAt: Date | null };
type PostRow = Omit<BoardPost, "createdAt" | "updatedAt" | "canEdit" | "canDelete" | "attachments"> & Dates;
type CommentRow = Omit<ResourceComment, keyof Dates | "canEdit" | "canDelete"> & Dates & {
  targetType: CommentTargetType; targetId: string;
};
const authorColumns = (alias: string) => `
  ${alias}.created_by_id AS "authorId",
  COALESCE((SELECT name FROM portal_users WHERE id = ${alias}.created_by_id), ${alias}.author_name) AS "authorName",
  ${alias}.created_at AS "createdAt", ${alias}.updated_at AS "updatedAt", ${alias}.deleted_at AS "deletedAt"`;
const postColumns = `p.id, p.title, p.body, p.visibility, p.tags, ${authorColumns("p")}`;
const commentColumns = `c.id, c.parent_id AS "parentId", c.body,
  c.target_type AS "targetType", c.target_id AS "targetId", ${authorColumns("c")}`;
const targets = {
  workflow: { table: "workflows", active: "" },
  agent: { table: "agent_catalog", active: "AND is_active = TRUE" },
  skill: { table: "skill_catalog", active: "AND is_active = TRUE" },
  tool: { table: "tools", active: "AND resource_kind = 'tool'" },
  data: { table: "tools", active: "AND resource_kind = 'data'" },
  post: { table: "board_posts", active: "AND deleted_at IS NULL" },
} as const;

function postSummary(row: PostRow, actor: AuthUser): BoardPostSummary {
  return {
    id: row.id, title: row.title, authorId: row.authorId, authorName: row.authorName,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
    canEdit: row.authorId === actor.id,
    canDelete: row.authorId === actor.id || actor.role === "master",
    visibility: row.visibility, tags: row.tags,
  };
}
function postView(row: PostRow, actor: AuthUser, attachments: BoardAttachment[]): BoardPost {
  return { ...postSummary(row, actor), body: row.body, attachments };
}
function commentView(row: CommentRow, actor: AuthUser): ResourceComment {
  return {
    id: row.id, parentId: row.parentId, body: row.body, authorId: row.authorId, authorName: row.authorName,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt?.toISOString() ?? null,
    canEdit: !row.deletedAt && row.authorId === actor.id,
    canDelete: !row.deletedAt && (row.authorId === actor.id || actor.role === "master"),
  };
}

@Injectable()
export class CommunityService {
  constructor(
    private readonly database: DatabaseService,
    private readonly accounts: AccountService,
    private readonly claw: ClawService,
    private readonly media: BoardMediaService,
  ) {}

  async listPosts(query: BoardQueryDto, actor: AuthUser): Promise<PageResult<BoardPostSummary>> {
    const pageSize = 20;
    const search = query.search?.trim() ?? "";
    const tag = query.tag?.trim().replace(/^#+/, "").toLowerCase() ?? "";
    const where = `p.deleted_at IS NULL AND (p.visibility='public' OR p.created_by_id=$2 OR $4::boolean)
      AND ($1 = '' OR p.title ILIKE '%' || $1 || '%' OR p.body ILIKE '%' || $1 || '%'
        OR EXISTS (SELECT 1 FROM UNNEST(p.tags) tag WHERE tag ILIKE '%' || $1 || '%'))
      AND ($3 = '' OR $3=ANY(p.tags))`;
    const [posts, count] = await Promise.all([
      this.database.query<PostRow>(
        `SELECT ${postColumns} FROM board_posts p WHERE ${where}
         ORDER BY p.created_at DESC, p.id LIMIT $5 OFFSET $6`, [search, actor.id, tag, actor.role === "master", pageSize, (query.page - 1) * pageSize],
      ),
      this.database.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM board_posts p WHERE ${where}`,
        [search, actor.id, tag, actor.role === "master"],
      ),
    ]);
    return { items: posts.rows.map((row) => postSummary(row, actor)), total: count.rows[0]!.total, page: query.page, pageSize };
  }

  async getPost(id: string, actor: AuthUser): Promise<BoardPost> {
    const row = await this.postRow(id, this.database);
    this.assertPostRead(row, actor);
    return postView(row, actor, await this.media.list(id));
  }

  async createPost(input: CreatePostDto, actor: AuthUser) {
    return this.transaction(async (client) => {
      const visibility = input.visibility ?? "public";
      const tags = input.tags ?? [];
      const attachmentIds = input.attachmentIds ?? [];
      if (!input.body.trim() && !attachmentIds.length) throw new BadRequestException("내용 또는 첨부파일을 입력하세요.");
      const inserted = await client.query(
        `INSERT INTO board_posts(id, title, body, created_by_id, author_name, visibility, tags)
         VALUES ($1, $2, $3, $4, $5, $6, $7::text[]) ON CONFLICT (id) DO NOTHING RETURNING id`,
        [input.requestId, input.title, input.body, actor.id, actor.name, visibility, tags],
      );
      const row = await this.postRow(input.requestId, client);
      if (row.deletedAt || row.authorId !== actor.id || row.title !== input.title || row.body !== input.body ||
          row.visibility !== visibility || JSON.stringify(row.tags) !== JSON.stringify(tags)) {
        throw new ConflictException("이미 사용된 작성 요청입니다. 새 요청으로 작성하세요.");
      }
      if (inserted.rowCount) await this.media.replace(row.id, attachmentIds, actor, client);
      const attachments = await this.media.list(row.id, client);
      if (!inserted.rowCount && attachments.map((file) => file.id).sort().join() !== [...attachmentIds].sort().join()) {
        throw new ConflictException("이미 사용된 작성 요청입니다. 새 요청으로 작성하세요.");
      }
      const post = postView(row, actor, attachments);
      if (inserted.rowCount) await this.accounts.audit(actor, "post", row.id, "create", post, client);
      return { post, clawBalance: await this.claw.balance(actor.id, client) };
    });
  }

  async updatePost(id: string, input: PostBodyDto, actor: AuthUser): Promise<BoardPost> {
    return this.transaction(async (client) => {
      const row = await this.postRow(id, client, true);
      this.assertPostRead(row, actor);
      if (row.authorId !== actor.id) throw new ForbiddenException("본인의 게시글만 수정할 수 있습니다.");
      const currentAttachments = await this.media.list(id, client);
      if (!input.body.trim() && !(input.attachmentIds ?? currentAttachments.map((file) => file.id)).length) {
        throw new BadRequestException("내용 또는 첨부파일을 입력하세요.");
      }
      await client.query(
        "UPDATE board_posts SET title=$2, body=$3, visibility=$4, tags=$5::text[], updated_at=NOW() WHERE id=$1",
        [id, input.title, input.body, input.visibility ?? row.visibility, input.tags ?? row.tags],
      );
      if (input.attachmentIds !== undefined) await this.media.replace(id, input.attachmentIds, actor, client);
      const updated = postView(await this.postRow(id, client), actor, await this.media.list(id, client));
      await this.accounts.audit(actor, "post", id, "update", updated, client);
      return updated;
    });
  }

  async deletePost(id: string, actor: AuthUser) {
    return this.transaction(async (client) => {
      const row = await this.postRow(id, client, true);
      this.assertPostRead(row, actor);
      if (row.authorId !== actor.id && actor.role !== "master") throw new ForbiddenException("게시글 삭제 권한이 없습니다.");
      await client.query("UPDATE board_posts SET title='', body='', deleted_at=NOW(), updated_at=NOW() WHERE id=$1", [id]);
      await client.query("UPDATE board_attachments SET expires_at=NOW()+INTERVAL '24 hours' WHERE post_id=$1", [id]);
      await this.accounts.audit(actor, "post", id, "delete", postView(row, actor, await this.media.list(id, client)), client);
      return { deleted: true as const };
    });
  }

  async listComments(type: CommentTargetType, targetId: string, actor: AuthUser): Promise<ResourceComment[]> {
    await this.assertTarget(type, targetId, actor, this.database);
    const { rows } = await this.database.query<CommentRow>(
      `SELECT ${commentColumns} FROM resource_comments c
       WHERE target_type=$1 AND target_id=$2 ORDER BY c.created_at, c.id`, [type, targetId],
    );
    return rows.map((row) => commentView(row, actor));
  }

  async createComment(type: CommentTargetType, targetId: string, input: CreateCommentDto, actor: AuthUser) {
    return this.transaction(async (client) => {
      await this.assertTarget(type, targetId, actor, client, true);
      if (input.parentId) {
        const { rows } = await client.query(
          `SELECT id FROM resource_comments WHERE id=$1 AND target_type=$2 AND target_id=$3
           AND deleted_at IS NULL FOR SHARE`, [input.parentId, type, targetId],
        );
        if (!rows.length) throw new NotFoundException("답글을 작성할 댓글을 찾을 수 없습니다.");
      }
      const inserted = await client.query(
        `INSERT INTO resource_comments(id, target_type, target_id, parent_id, body, created_by_id, author_name)
         VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING RETURNING id`,
        [input.requestId, type, targetId, input.parentId ?? null, input.body, actor.id, actor.name],
      );
      const row = await this.commentRow(input.requestId, client);
      if (row.deletedAt || row.authorId !== actor.id || row.body !== input.body ||
          row.targetType !== type || row.targetId !== targetId || row.parentId !== (input.parentId ?? null)) {
        throw new ConflictException("이미 사용된 댓글 요청입니다. 새 요청으로 작성하세요.");
      }
      const comment = commentView(row, actor);
      if (inserted.rowCount) await this.accounts.audit(actor, "comment", row.id, "create", comment, client);
      return { comment, clawBalance: await this.claw.balance(actor.id, client) };
    });
  }

  async updateComment(type: CommentTargetType, targetId: string, id: string, body: string, actor: AuthUser) {
    return this.mutateComment(type, targetId, id, actor, async (row, client) => {
      if (row.authorId !== actor.id) throw new ForbiddenException("본인의 댓글만 수정할 수 있습니다.");
      await client.query("UPDATE resource_comments SET body=$2, updated_at=NOW() WHERE id=$1", [id, body]);
      const updated = commentView(await this.commentRow(id, client), actor);
      await this.accounts.audit(actor, "comment", id, "update", updated, client);
      return updated;
    });
  }

  async deleteComment(type: CommentTargetType, targetId: string, id: string, actor: AuthUser) {
    return this.mutateComment(type, targetId, id, actor, async (row, client) => {
      if (row.authorId !== actor.id && actor.role !== "master") throw new ForbiddenException("댓글 삭제 권한이 없습니다.");
      await client.query("UPDATE resource_comments SET body='', deleted_at=NOW(), updated_at=NOW() WHERE id=$1", [id]);
      await this.accounts.audit(actor, "comment", id, "delete", commentView(row, actor), client);
      return { deleted: true as const };
    });
  }

  private async mutateComment<T>(
    type: CommentTargetType, targetId: string, id: string, actor: AuthUser,
    work: (row: CommentRow, client: PoolClient) => Promise<T>,
  ): Promise<T> {
    return this.transaction(async (client) => {
      await this.assertTarget(type, targetId, actor, client, true);
      const row = await this.commentRow(id, client, true);
      if (row.deletedAt || row.targetType !== type || row.targetId !== targetId) {
        throw new NotFoundException("댓글을 찾을 수 없습니다.");
      }
      return work(row, client);
    });
  }

  private async assertTarget(type: CommentTargetType, id: string, actor: AuthUser, client: Reader, lock = false) {
    const target = targets[type];
    const { rows } = await client.query<{ visibility: "public" | "private"; createdById: string | null }>(
      `SELECT visibility, created_by_id AS "createdById"
       FROM ${target.table} WHERE id::text=$1 ${target.active} ${lock ? "FOR SHARE" : ""}`, [id],
    );
    const isPrivateBoardVisible = type === "post" && actor.role === "master";
    if (!rows[0] || (!isPrivateBoardVisible && !this.accounts.canRead(actor, rows[0]))) {
      throw new NotFoundException("대상을 찾을 수 없습니다.");
    }
  }

  private assertPostRead(row: PostRow, actor: AuthUser) {
    if (
      row.deletedAt ||
      (row.visibility === "private" && row.authorId !== actor.id && actor.role !== "master")
    ) {
      throw new NotFoundException("게시글을 찾을 수 없습니다.");
    }
  }

  private async postRow(id: string, client: Reader, lock = false): Promise<PostRow> {
    const { rows } = await client.query<PostRow>(
      `SELECT ${postColumns} FROM board_posts p WHERE p.id=$1 ${lock ? "FOR UPDATE" : ""}`, [id],
    );
    if (!rows[0]) throw new NotFoundException("게시글을 찾을 수 없습니다.");
    return rows[0];
  }
  private async commentRow(id: string, client: Reader, lock = false): Promise<CommentRow> {
    const { rows } = await client.query<CommentRow>(
      `SELECT ${commentColumns} FROM resource_comments c WHERE c.id=$1 ${lock ? "FOR UPDATE" : ""}`, [id],
    );
    if (!rows[0]) throw new NotFoundException("댓글을 찾을 수 없습니다.");
    return rows[0];
  }
  private async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.database.connect();
    try {
      await client.query("BEGIN");
      const value = await work(client);
      await client.query("COMMIT");
      return value;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
