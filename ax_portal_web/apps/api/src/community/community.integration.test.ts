import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { join, resolve } from "node:path";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { Module, UnauthorizedException, ValidationPipe, type INestApplication } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { Pool } from "pg";
import { findProjectRoot } from "../project-root.js";
import { databaseSchema } from "../database/database.schema.js";
import { DatabaseService } from "../database/database.service.js";
import { AccountService } from "../auth/account.service.js";
import { AuthController } from "../auth/auth.controller.js";
import { AuthGuard } from "../auth/auth.guard.js";
import { ClawService } from "../auth/claw.service.js";
import { LdapAuthService } from "../auth/ldap-auth.service.js";
import { SessionService } from "../auth/session.service.js";
import { BoardController, ClawController, CommentsController } from "./community.controller.js";
import { CommunityService } from "./community.service.js";
import { BoardMediaService } from "./board-media.service.js";
import { BoardMediaController, mediaRange } from "./board-media.controller.js";
import { PortalService } from "../portal/core/portal.service.js";
import { ToolsService } from "../portal/tools/tools.service.js";
import { AgentsController } from "../portal/agents/agents.controller.js";
import { SkillsController } from "../portal/skills/skills.controller.js";
import { ToolsController } from "../portal/tools/tools.controller.js";
import { WorkflowsController } from "../portal/workflows/workflows.controller.js";
import { LlmRunService } from "../llm/llm-run.service.js";
import { DataController } from "../portal/data/data.controller.js";

describe("PostgreSQL claw and community integration", () => {
  const schema = `community_test_${randomUUID().replaceAll("-", "")}`;
  let admin: Pool;
  let database: Pool;
  let app: INestApplication;
  let base: string;
  let alice: string;
  let bob: string;
  let master: string;
  let uploadDirectory: string;
  const workflowId = randomUUID();
  const privateId = randomUUID();

  async function request(path: string, cookie = "", method = "GET", body?: unknown, key?: string) {
    return fetch(`${base}/api${path}`, {
      method,
      headers: { "Content-Type": "application/json", Cookie: cookie, ...(key ? { "Idempotency-Key": key } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
  async function login(username: string, key?: string) {
    const response = await request("/auth/login", "", "POST", { username, password: "fixture-password" }, key);
    assert.equal(response.status, 201);
    return response.headers.get("set-cookie")!.split(";")[0]!;
  }
  async function balance(cookie: string) {
    const response = await request("/claw", cookie);
    assert.equal(response.status, 200);
    return (await response.json()).balance as number;
  }
  async function createComment(type: string, id: string, cookie: string, body: string, parentId?: string, requestId = randomUUID()) {
    return request(`/comments/${type}/${id}`, cookie, "POST", { requestId, body, ...(parentId ? { parentId } : {}) });
  }

  before(async () => {
    await ConfigModule.forRoot({ envFilePath: resolve(findProjectRoot(), ".env") });
    uploadDirectory = await mkdtemp(join(tmpdir(), "portal-board-test-"));
    const config = new ConfigService({
      AUTH_SESSION_SECRET: "community-integration-test-secret", BOARD_STORAGE_DIR: uploadDirectory,
      TOOLS_STORAGE_DIR: uploadDirectory,
    });
    const options = {
      host: config.get("POSTGRES_HOST", "127.0.0.1"),
      port: Number(config.get("POSTGRES_PORT", "5432")),
      database: config.get("POSTGRES_DB", "workflow_portal"),
      user: config.get("POSTGRES_USER") || process.env.USER,
      password: config.get("POSTGRES_PASSWORD") || undefined,
      connectionTimeoutMillis: 5000,
    };
    admin = new Pool(options);
    await admin.query(`CREATE SCHEMA ${schema}`);
    database = new Pool({ ...options, options: `-c search_path=${schema}` });
    await database.query(databaseSchema);
    @Module({
      controllers: [AuthController, BoardController, CommentsController, ClawController, BoardMediaController,
        AgentsController, SkillsController, ToolsController, WorkflowsController, DataController],
      providers: [
        { provide: DatabaseService, useValue: database },
        { provide: ConfigService, useValue: config },
        { provide: LlmRunService, useValue: {} },
        { provide: LdapAuthService, useValue: {
          authenticate: async (username: string) => {
            if (!["alice", "bob", "test"].includes(username)) throw new UnauthorizedException();
            return { user: { id: username, name: username, mail: `${username}@example.test`,
              department: "", departmentCode: "", description: "" } };
          },
        } },
        AccountService, SessionService, AuthGuard, ClawService, CommunityService, BoardMediaService, PortalService, ToolsService,
      ],
    })
    class TestModule {}
    app = await NestFactory.create(TestModule, { logger: false });
    app.setGlobalPrefix("api");
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    app.useGlobalGuards(app.get(AuthGuard));
    await app.listen(0, "127.0.0.1");
    base = await app.getUrl();
    alice = await login("alice");
    bob = await login("bob");
    master = await login("test");
  });
  after(async () => {
    if (app) await app.close();
    if (database) await database.end();
    if (admin) {
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await admin.end();
    }
    if (uploadDirectory) await rm(uploadDirectory, { recursive: true, force: true });
  });

  test("requires authentication and rejects invalid input and targets", async () => {
    assert.equal((await request("/board/posts")).status, 401);
    for (const body of [
      { title: " ", body: "text", requestId: randomUUID() },
      { title: "title", body: " ", requestId: randomUUID() },
      { title: "title", body: "text", requestId: "bad" },
      { title: "title", body: "text", requestId: randomUUID(), visibility: null },
      { title: "title", body: "text", requestId: randomUUID(), tags: null },
      { title: "title", body: "text", requestId: randomUUID(), tags: ["bad tag"] },
      { title: "title", body: "text", requestId: randomUUID(), attachmentIds: Array.from({ length: 11 }, () => randomUUID()) },
    ]) assert.equal((await request("/board/posts", alice, "POST", body)).status, 400);
    assert.equal((await request("/comments/unknown/id", alice)).status, 400);
    assert.equal((await request("/board/posts/not-a-uuid", alice)).status, 400);
    assert.equal((await request("/claw?page=0", alice)).status, 400);
    assert.equal((await request("/board/posts?search=x", alice)).status, 200);
  });

  test("resource API retries return the original resource and award once for all four creation paths", async () => {
    const initial = await balance(alice);
    const inputs = [
      ["/workflows", { name: "Retry workflow", visibility: "public" }],
      ["/agents", { name: "Retry agent", description: "", kind: "rest", baseUrl: base, executionPath: "/run", visibility: "public" }],
      ["/skills", { name: "Retry skill", kind: "document", markdown: "# Skill", visibility: "public" }],
      ["/tools", { name: "Retry tool", sourceType: "url", url: "https://example.test", visibility: "public" }],
    ] as const;
    for (const [path, input] of inputs) {
      const key = randomUUID();
      const first = await request(path, alice, "POST", input, key);
      assert.equal(first.status, 201, `${path}: ${await first.clone().text()}`);
      const second = await request(path, alice, "POST", input, key);
      assert.equal(second.status, 201);
      assert.equal((await first.json()).id, (await second.json()).id);
      assert.equal((await request(path, alice, "POST", input, "invalid")).status, 400);
    }
    assert.equal(await balance(alice), initial + 20);
  });

  test("Data supports real files, replay cleanup, tags, search, privacy, independent Tool routes and persistent claw", async () => {
    const initial = await balance(alice);
    const fileCount = (await readdir(uploadDirectory)).length;
    const key = randomUUID();
    const upload = () => {
      const body = new FormData();
      body.set("name", "Sensor sample");
      body.set("description", "Robot measurements");
      body.set("sourceType", "file");
      body.set("visibility", "private");
      body.set("tags", "AI, 로봇");
      body.set("file", new Blob(["time,value\n0,42\n"], { type: "text/csv" }), "sensor.csv");
      return fetch(`${base}/api/data`, { method: "POST", headers: { Cookie: alice, "Idempotency-Key": key }, body });
    };
    const response = await upload();
    assert.equal(response.status, 201, await response.clone().text());
    const data = await response.json();
    assert.deepEqual(data.tags, ["ai", "로봇"]);
    assert.equal((await (await upload()).json()).id, data.id);
    assert.equal((await readdir(uploadDirectory)).length, fileCount + 1);
    assert.equal(await balance(alice), initial + 5);
    assert.equal((await (await request("/data?search=measurements&tag=AI", alice)).json()).length, 1);
    assert.equal((await (await request("/tools", alice)).json()).some((item: { id: string }) => item.id === data.id), false);
    assert.equal((await request(`/tools/${data.id}/download`, alice)).status, 404);
    assert.equal((await request(`/comments/tool/${data.id}`, alice)).status, 404);
    for (const cookie of [bob]) {
      assert.equal((await (await request("/data?search=Sensor", cookie)).json()).length, 0);
      assert.equal((await request(`/data/${data.id}/download`, cookie)).status, 404);
      assert.equal((await createComment("data", data.id, cookie, "private")).status, 404);
    }
    const download = await request(`/data/${data.id}/download`, alice);
    assert.equal(download.status, 200);
    assert.ok(download.headers.get("content-disposition")?.startsWith("attachment;"));
    assert.equal(await download.text(), "time,value\n0,42\n");
    const updated = await request(`/data/${data.id}`, alice, "PATCH", { visibility: "public", tags: ["센서"] });
    assert.equal(updated.status, 200, await updated.clone().text());
    assert.equal((await request(`/data/${data.id}/download`, bob)).status, 200);
    assert.equal((await createComment("data", data.id, bob, "dataset comment")).status, 201);
    assert.equal((await request(`/data/${data.id}`, bob, "DELETE")).status, 403);
    assert.equal((await request(`/data/${data.id}`, alice, "DELETE")).status, 200);
    assert.equal((await request(`/comments/data/${data.id}`, alice)).status, 404);
    assert.equal((await readdir(uploadDirectory)).length, fileCount);
    assert.equal(await balance(alice), initial + 5);
  });

  test("rewards every login, deduplicates replayed login requests, and never rewards session reads or failed logins", async () => {
    const initial = await balance(alice);
    await request("/auth/me", alice);
    assert.equal((await request("/auth/login", "", "POST", { username: "invalid", password: "bad" })).status, 401);
    assert.equal(await balance(alice), initial);
    const key = randomUUID();
    await login("alice", key);
    await login("alice", key);
    assert.equal(await balance(alice), initial + 1);
    await login("alice");
    assert.equal(await balance(alice), initial + 2);
    const bobInitial = await balance(bob);
    await database.query("UPDATE portal_users SET is_active=FALSE WHERE id='bob'");
    assert.equal((await request("/auth/login", "", "POST", { username: "bob", password: "bad" })).status, 403);
    await database.query("UPDATE portal_users SET is_active=TRUE WHERE id='bob'");
    assert.equal(await balance(bob), bobInitial);
  });

  test("all four resource insertions award exactly five, atomically, without rewarding edits or seed data", async () => {
    const initial = await balance(alice);
    await database.query(
      "INSERT INTO workflows(id,name,visibility,created_by_id) VALUES ($1,'public','public','alice'),($2,'private','private','alice')",
      [workflowId, privateId],
    );
    await database.query(
      "INSERT INTO agent_catalog(id,stage_id,name,base_url,execution_path,created_by_id) VALUES ('owned-agent','stage','Agent','','','alice')",
    );
    await database.query("INSERT INTO skill_catalog(id,name,kind,created_by_id) VALUES ('owned-skill','Skill','document','alice')");
    await database.query(
      "INSERT INTO tools(id,name,source_type,url,created_by_id) VALUES ($1,'Tool','url','https://example.test','alice')", [randomUUID()],
    );
    assert.equal(await balance(alice), initial + 25);
    await database.query("UPDATE workflows SET name='updated' WHERE id=$1", [workflowId]);
    await database.query("INSERT INTO workflows(id,name) VALUES ($1,'system')", [randomUUID()]);
    assert.equal(await balance(alice), initial + 25);
    const client = await database.connect();
    try {
      await client.query("BEGIN");
      await client.query("INSERT INTO workflows(id,name,created_by_id) VALUES ($1,'rolled back','alice')", [randomUUID()]);
      await client.query("ROLLBACK");
    } finally { client.release(); }
    assert.equal(await balance(alice), initial + 25);
  });

  test("resource comments obey visibility for every operation, even for masters", async () => {
    for (const cookie of [bob]) {
      assert.equal((await request(`/comments/workflow/${privateId}`, cookie)).status, 404);
      assert.equal((await createComment("workflow", privateId, cookie, "hidden")).status, 404);
    }
    const created = await createComment("workflow", privateId, alice, "private comment");
    assert.equal(created.status, 201);
    const id = (await created.json()).comment.id;
    for (const cookie of [bob, master]) {
      assert.equal((await request(`/comments/workflow/${privateId}/${id}`, cookie, "PATCH", { body: "edit" })).status, 404);
      assert.equal((await request(`/comments/workflow/${privateId}/${id}`, cookie, "DELETE")).status, 404);
    }
    for (const type of ["agent", "skill"]) {
      const id = `owned-${type}`;
      assert.equal((await createComment(type, id, bob, `${type} comment`)).status, 201);
    }
    const tool = await database.query<{ id: string }>("SELECT id FROM tools LIMIT 1");
    assert.equal((await createComment("tool", tool.rows[0]!.id, bob, "tool comment")).status, 201);
  });

  test("supports threaded replies, concurrent replay deduplication, author editing, master deletion and tombstones", async () => {
    const initial = await balance(alice);
    const key = randomUUID();
    const responses = await Promise.all([
      createComment("workflow", workflowId, alice, "parent", undefined, key),
      createComment("workflow", workflowId, alice, "parent", undefined, key),
    ]);
    assert.deepEqual(responses.map((response) => response.status), [201, 201]);
    const parent = (await responses[0]!.json()).comment;
    assert.equal(await balance(alice), initial + 1);
    const replyResponse = await createComment("workflow", workflowId, bob, "reply", parent.id);
    assert.equal(replyResponse.status, 201);
    const reply = (await replyResponse.json()).comment;
    assert.equal(reply.parentId, parent.id);
    assert.equal((await createComment("workflow", privateId, alice, "wrong target", parent.id)).status, 404);
    assert.equal((await request(`/comments/workflow/${workflowId}/${parent.id}`, bob, "PATCH", { body: "hijack" })).status, 403);
    assert.equal((await request(`/comments/workflow/${workflowId}/${parent.id}`, bob, "DELETE")).status, 403);
    assert.equal((await request(`/comments/workflow/${workflowId}/${parent.id}`, master, "PATCH", { body: "master edit" })).status, 403);
    assert.equal((await request(`/comments/workflow/${workflowId}/${parent.id}`, alice, "PATCH", { body: "edited" })).status, 200);
    assert.equal(await balance(alice), initial + 1);
    assert.equal((await request(`/comments/workflow/${workflowId}/${parent.id}`, master, "DELETE")).status, 200);
    const comments = await (await request(`/comments/workflow/${workflowId}`, bob)).json();
    assert.equal(comments.find((comment: { id: string }) => comment.id === parent.id).body, "");
    assert.ok(comments.find((comment: { id: string }) => comment.id === parent.id).deletedAt);
    assert.ok(comments.find((comment: { id: string }) => comment.id === reply.id));
    assert.equal(await balance(alice), initial + 1);
  });

  test("free board supports search, read, idempotent creation, ownership, replies and master moderation", async () => {
    const initial = await balance(alice);
    const input = { requestId: randomUUID(), title: "unique-board-search", body: "<script>literal text</script>" };
    const first = await request("/board/posts", alice, "POST", input);
    assert.equal(first.status, 201);
    const post = (await first.json()).post;
    assert.equal((await request("/board/posts", alice, "POST", input)).status, 201);
    assert.equal((await request("/board/posts", bob, "POST", input)).status, 409);
    assert.equal(await balance(alice), initial + 5);
    const found = await (await request("/board/posts?search=unique-board-search", bob)).json();
    assert.equal(found.total, 1);
    assert.equal(found.items[0].canEdit, false);
    assert.equal((await (await request(`/board/posts/${post.id}`, bob)).json()).body, input.body);
    assert.equal((await request(`/board/posts/${post.id}`, bob, "PATCH", { title: "bad", body: "bad" })).status, 403);
    assert.equal((await request(`/board/posts/${post.id}`, bob, "DELETE")).status, 403);
    assert.equal((await request(`/board/posts/${post.id}`, master, "PATCH", { title: "bad", body: "bad" })).status, 403);
    assert.equal((await request(`/board/posts/${post.id}`, alice, "PATCH", { title: "edited", body: "changed" })).status, 200);
    assert.equal(await balance(alice), initial + 5);
    const comment = await createComment("post", post.id, bob, "board comment");
    assert.equal(comment.status, 201);
    assert.equal((await createComment("post", post.id, alice, "board reply", (await comment.json()).comment.id)).status, 201);
    assert.equal((await request(`/board/posts/${post.id}`, master, "DELETE")).status, 200);
    assert.equal((await request(`/board/posts/${post.id}`, bob)).status, 404);
    assert.equal((await request(`/comments/post/${post.id}`, bob)).status, 404);
    assert.equal(await balance(alice), initial + 6);
  });

  test("private posts, tags and attached media enforce owner-only access, including direct file URLs and ranges", async () => {
    const initial = await balance(alice);
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==", "base64");
    const form = new FormData();
    form.set("file", new Blob([png], { type: "image/png" }), "image.png");
    const upload = await fetch(`${base}/api/board/uploads`, { method: "POST", headers: { Cookie: alice }, body: form });
    assert.equal(upload.status, 201);
    const media = await upload.json();
    assert.equal(media.mediaType, "image/png");
    assert.equal((await request(media.url.slice(4), bob)).status, 404);
    const postInput = { requestId: randomUUID(), title: "private media", body: "", visibility: "private", tags: ["#AI", "로봇"], attachmentIds: [media.id] };
    const posted = await request("/board/posts", alice, "POST", postInput);
    assert.equal(posted.status, 201, await posted.clone().text());
    const post = (await posted.json()).post;
    assert.deepEqual(post.tags, ["ai", "로봇"]);
    assert.equal(post.attachments[0].id, media.id);
    for (const cookie of [bob]) {
      assert.equal((await request(`/board/posts/${post.id}`, cookie)).status, 404);
      assert.equal((await request(`/comments/post/${post.id}`, cookie)).status, 404);
      assert.equal((await request(media.url.slice(4), cookie)).status, 404);
      assert.equal((await request(`/board/posts/${post.id}`, cookie, "DELETE")).status, 404);
      const filtered = await (await request("/board/posts?tag=ai&search=private", cookie)).json();
      assert.equal(filtered.total, 0);
    }
    assert.equal((await (await request("/board/posts?tag=AI", alice)).json()).total, 1);
    assert.equal((await request(`/board/posts/${post.id}`, master)).status, 200);
    assert.equal((await request(`/comments/post/${post.id}`, master)).status, 200);
    assert.equal((await request(media.url.slice(4), master)).status, 200);
    assert.equal((await (await request("/board/posts?tag=ai&search=private", master)).json()).total, 1);
    const full = await fetch(`${base}${media.url}`, { headers: { Cookie: alice } });
    assert.equal(full.status, 200);
    assert.equal(full.headers.get("content-type"), "image/png");
    assert.equal(full.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(Buffer.from(await full.arrayBuffer()), png);
    const range = await fetch(`${base}${media.url}`, { headers: { Cookie: alice, Range: "bytes=0-7" } });
    assert.equal(range.status, 206);
    assert.equal(range.headers.get("content-range"), `bytes 0-7/${png.length}`);
    assert.deepEqual(Buffer.from(await range.arrayBuffer()), png.subarray(0, 8));
    const invalid = await fetch(`${base}${media.url}`, { headers: { Cookie: alice, Range: "bytes=9999-" } });
    assert.equal(invalid.status, 416);
    assert.equal(invalid.headers.get("content-range"), `bytes */${png.length}`);
    assert.equal((await request("/board/posts", bob, "POST", {
      requestId: randomUUID(), title: "steal", body: "", attachmentIds: [media.id],
    })).status, 400);
    const changed = await request(`/board/posts/${post.id}`, alice, "PATCH", { title: post.title, body: "", visibility: "public" });
    assert.equal(changed.status, 200);
    assert.equal((await request(media.url.slice(4), bob)).status, 200);
    assert.equal((await (await request(`/board/posts/${post.id}`, alice)).json()).attachments.length, 1);
    await request(`/board/posts/${post.id}`, alice, "PATCH", { title: post.title, body: "removed", attachmentIds: [] });
    assert.equal((await request(media.url.slice(4), bob)).status, 404);
    assert.equal(await balance(alice), initial + 5);
  });

  test("rejects spoofed media and enforces exact image/video thresholds", async () => {
    const attack = new FormData();
    attack.set("file", new Blob(["<svg onload='alert(1)'/>"], { type: "image/png" }), "image.png");
    assert.equal((await fetch(`${base}/api/board/uploads`, { method: "POST", headers: { Cookie: alice }, body: attack })).status, 400);
    const service = app.get(BoardMediaService);
    const actor = (await (await request("/auth/me", alice)).json()).user;
    const atLimit = Buffer.alloc(10 * 1024 * 1024);
    atLimit.set([137, 80, 78, 71, 13, 10, 26, 10]);
    const imageForm = new FormData();
    imageForm.set("file", new Blob([atLimit], { type: "image/png" }), "limit.png");
    const imageResponse = await fetch(`${base}/api/board/uploads`, { method: "POST", headers: { Cookie: alice }, body: imageForm });
    assert.equal(imageResponse.status, 201);
    const saved = await imageResponse.json();
    assert.equal(saved.size, 10 * 1024 * 1024);
    const oversizedImage = Buffer.concat([atLimit, Buffer.alloc(1)]);
    await assert.rejects(service.upload({ originalname: "big.png", buffer: oversizedImage, size: oversizedImage.length }, actor), /10MB/);
    const video = Buffer.alloc(100 * 1024 * 1024);
    video.write("ftypisom", 4, "ascii");
    const videoForm = new FormData();
    videoForm.set("file", new Blob([video], { type: "video/mp4" }), "limit.mp4");
    const videoResponse = await fetch(`${base}/api/board/uploads`, { method: "POST", headers: { Cookie: alice }, body: videoForm });
    assert.equal(videoResponse.status, 201, await videoResponse.clone().text());
    assert.equal((await videoResponse.json()).size, video.length);
    const oversizedVideo = Buffer.alloc(100 * 1024 * 1024 + 1);
    oversizedVideo.write("ftypisom", 4, "ascii");
    await assert.rejects(service.upload({ originalname: "big.mp4", buffer: oversizedVideo, size: oversizedVideo.length }, actor), /100MB/);
    assert.deepEqual(mediaRange("bytes=-3", 10), { start: 7, end: 9 });
    assert.deepEqual(mediaRange("bytes=3-", 10), { start: 3, end: 9 });
    assert.deepEqual(mediaRange("bytes=0-999", 10), { start: 0, end: 9 });
    for (const value of ["bytes=-0", "bytes=-", "bytes=9-3", "bytes=0-1,4-5", "bytes=9007199254740992-"]) {
      assert.throws(() => mediaRange(value, 10), /파일 범위/);
    }
  });

  test("resource deletion and schema reinitialization preserve rewards without backfilling", async () => {
    const initial = await balance(alice);
    await database.query("DELETE FROM workflows WHERE id=$1", [workflowId]);
    assert.equal((await request(`/comments/workflow/${workflowId}`, alice)).status, 404);
    await database.query(databaseSchema);
    assert.equal(await balance(alice), initial);
    const ownHistory = await (await request("/claw", bob)).json();
    assert.ok(ownHistory.items.every((entry: { eventKey: string }) => !entry.eventKey.includes("alice")));
    assert.equal((await request("/auth/me", alice)).status, 200);
  });
});
