import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { BadGatewayException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Client } from "pg";
import type { DailyVideoItem } from "@workflow/shared";
import { DatabaseService } from "../../database/database.service.js";
import { YouTubeService } from "./youtube.service.js";

const start = Date.parse("2026-12-04T03:00:00Z");
const hour = 60 * 60 * 1000;

function setup(t: TestContext, apiKey = "test-key") {
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const config = new ConfigService({ YOUTUBE_API_KEY: apiKey });
  const database = new DatabaseService(config);
  t.after(() => database.end());
  const client = Object.assign(new Client(), { release: t.mock.fn() });
  let stored: {
    items: DailyVideoItem[];
    updated_at: Date | null;
    selection_version: number;
  } = {
    items: [],
    updated_at: null,
    selection_version: 0,
  };
  const query = t.mock.method(
    client,
    "query",
    async (sql: string, values: unknown[] = []) => {
      if (sql.includes("SELECT items")) {
        return { rows: [stored] };
      }
      if (sql.includes("UPDATE daily_video_feeds")) {
        assert.equal(typeof values[0], "string");
        stored = {
          items: JSON.parse(String(values[0])) as DailyVideoItem[],
          updated_at: new Date(),
          selection_version: Number(values[1]),
        };
        return { rows: [stored] };
      }
      return { rows: [] };
    },
  );
  const connect = t.mock.method(database, "connect", async () => client);
  const candidates = new Map<string, ReturnType<typeof searchItem>>();
  const details = new Map<string, {
    duration?: string;
    title?: string;
    description?: string;
    tags?: string[];
    embeddable?: boolean;
    privacyStatus?: string;
  } | null>();
  const respond = (
    input: Parameters<typeof globalThis.fetch>[0],
    items = [searchItem(0, "AI model technology demonstration")],
  ) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/videos")) {
      return Response.json({
        items: (url.searchParams.get("id") ?? "").split(",").flatMap((id) => {
          const candidate = candidates.get(id);
          const override = details.get(id);
          if (!candidate || override === null) return [];
          return [{
            id,
            snippet: {
              ...candidate.snippet,
              title: override?.title ?? candidate.snippet.title,
              description: override?.description ?? candidate.snippet.description,
              tags: override?.tags ?? [],
            },
            contentDetails: { duration: override?.duration ?? "PT10M" },
            status: {
              embeddable: override?.embeddable ?? true,
              privacyStatus: override?.privacyStatus ?? "public",
            },
          }];
        }),
      });
    }
    for (const item of items) candidates.set(item.id.videoId, item);
    return Response.json({ items });
  };
  const fetch = t.mock.method(globalThis, "fetch", async (
    input: Parameters<typeof globalThis.fetch>[0],
    init?: RequestInit,
  ) => {
    assert.ok(!String(input).includes("test-key"));
    assert.deepEqual(init?.headers, { "X-Goog-Api-Key": "test-key" });
    return respond(input);
  });
  return {
    service: new YouTubeService(database, config),
    newService: () => new YouTubeService(database, config),
    fetch,
    query,
    connect,
    client,
    respond,
    details,
    stored: () => stored,
  };
}

test("persists a successful search in PostgreSQL and refreshes only at one hour", async (t) => {
  const f = setup(t);
  const first = await f.service.getFeed();
  assert.equal(first.items.length, 1);
  assert.equal(first.updatedAt, new Date(start).toISOString());
  assert.deepEqual(f.stored().items, first.items);
  t.mock.timers.tick(hour - 1);
  assert.deepEqual(await f.service.getFeed(), first);
  assert.equal(f.fetch.mock.callCount(), 4);
  t.mock.timers.tick(1);
  const refreshed = await f.service.getFeed();
  assert.equal(refreshed.updatedAt, new Date(start + hour).toISOString());
  assert.equal(f.fetch.mock.callCount(), 8);
  assert.ok(f.query.mock.calls.some(({ arguments: [sql] }) => sql.includes("FOR UPDATE")));
});

test("a new API service instance reuses the saved DB feed", async (t) => {
  const f = setup(t);
  const first = await f.service.getFeed();
  t.mock.timers.tick(1000);
  assert.deepEqual(await f.newService().getFeed(), first);
  assert.equal(f.fetch.mock.callCount(), 4);
});

test("concurrent page visits share the same database transaction and search", async (t) => {
  const f = setup(t);
  const feeds = await Promise.all([
    f.service.getFeed(), f.service.getFeed(), f.service.getFeed(),
  ]);
  assert.ok(feeds.every((feed) => feed.updatedAt === feeds[0].updatedAt));
  assert.equal(f.fetch.mock.callCount(), 4);
  assert.equal(f.connect.mock.callCount(), 1);
  assert.equal(f.client.release.mock.callCount(), 1);
});

test("failed refresh rolls back without changing the saved feed and permits retry", async (t) => {
  const f = setup(t);
  const first = await f.service.getFeed();
  t.mock.timers.tick(hour);
  f.fetch.mock.mockImplementation(async () => Response.json({}, { status: 403 }));
  await assert.rejects(f.service.getFeed(), BadGatewayException);
  assert.deepEqual(f.stored().items, first.items);
  assert.equal(f.stored().updated_at?.toISOString(), first.updatedAt);
  assert.equal(f.query.mock.calls.at(-1)?.arguments[0], "ROLLBACK");
  assert.equal(f.client.release.mock.callCount(), 2);
  f.fetch.mock.restore();
  const retry = t.mock.method(globalThis, "fetch", async () => Response.json({ items: [] }));
  await f.service.getFeed();
  assert.equal(retry.mock.callCount(), 3);
  assert.equal(f.stored().updated_at?.toISOString(), new Date(start + hour).toISOString());
});

test("missing API key surfaces an error without writing a successful update", async (t) => {
  const f = setup(t, "");
  await assert.rejects(f.service.getFeed(), ServiceUnavailableException);
  assert.equal(f.fetch.mock.callCount(), 0);
  assert.equal(f.stored().updated_at, null);
  assert.equal(f.query.mock.calls.at(-1)?.arguments[0], "ROLLBACK");
});

test("replaces a recently saved feed when its selection rules are outdated", async (t) => {
  const f = setup(t);
  await f.service.getFeed();
  const currentVersion = f.stored().selection_version;
  f.stored().selection_version = 0;
  t.mock.timers.tick(1000);
  const refreshed = await f.newService().getFeed();
  assert.equal(f.fetch.mock.callCount(), 8);
  assert.equal(refreshed.updatedAt, new Date(start + 1000).toISOString());
  assert.equal(f.stored().selection_version, currentVersion);
});

function searchItem(id: number, title: string, description = "") {
  return {
    id: { videoId: `v${String(id).padStart(10, "0")}` },
    snippet: {
      title,
      description,
      publishedAt: "2026-12-03T00:00:00Z",
      thumbnails: { high: { url: "https://i.ytimg.com/test.jpg" } },
    },
  };
}

test("selects technical demos and talks across topics without dramas, music videos or duplicates", async (t) => {
  const f = setup(t);
  f.fetch.mock.mockImplementation(async (input: Parameters<typeof globalThis.fetch>[0]) => {
    const query = new URL(String(input)).searchParams.get("q") ?? "";
    const items = query.includes("AI model")
      ? [
          searchItem(1, "AI 드라마: 가족의 사연", "AI technology demonstration"),
          searchItem(2, "LLM inference technical talk"),
          searchItem(3, "AI music video", "Artificial intelligence demo"),
          searchItem(4, "Today's AI news and stock prices"),
          searchItem(8, "AI Interview Questions and Answers", "Technical talk"),
          searchItem(9, "로봇 엔지니어 면접 질문", "로봇 기술 인터뷰"),
          searchItem(11, "AI RATING 1-10! #comedy #interview", "Artificial intelligence"),
          searchItem(12, "What Is Temperature in LLM Generation? (Interview Answer) #interviewprep"),
          searchItem(13, "Interview Through One Failure | LLM Interview Practice"),
        ]
      : query.includes("robotics")
        ? [
            searchItem(5, "Robot arm grasping demonstration"),
            searchItem(2, "LLM inference technical talk"),
          ]
        : [
            searchItem(6, "Humanoid robot demo #shorts"),
            searchItem(7, "휴머노이드 기술 강연", "Intro music credits"),
            searchItem(10, "Humanoid robotics researcher interview"),
          ];
    return f.respond(input, items);
  });
  const feed = await f.service.getFeed();
  assert.deepEqual(feed.items.map((item) => item.title), [
    "LLM inference technical talk",
    "Robot arm grasping demonstration",
    "휴머노이드 기술 강연",
    "Humanoid robotics researcher interview",
  ]);
});

test("balances twenty long-form videos across actual topics and batches detailed lookups", async (t) => {
  const f = setup(t);
  let topic = 0;
  f.fetch.mock.mockImplementation(async (input: Parameters<typeof globalThis.fetch>[0]) => {
    const group = topic++;
    const titles = ["AI model", "Robot arm", "Humanoid"];
    return f.respond(input, Array.from({ length: 30 }, (_, index) =>
      searchItem(group * 100 + index, `${titles[group]} demo topic ${group} video ${index}`)));
  });
  const feed = await f.service.getFeed();
  assert.equal(feed.items.length, 20);
  assert.equal(new Set(feed.items.map((item) => item.id)).size, 20);
  assert.deepEqual(feed.items.map((item) => item.topic), [
    "ai", "robotics", "humanoid", "ai", "robotics", "humanoid",
    "ai", "robotics", "humanoid", "ai", "robotics", "humanoid",
    "ai", "robotics", "humanoid", "ai", "robotics", "humanoid",
    "ai", "robotics",
  ]);
  const lookups = f.fetch.mock.calls
    .map(({ arguments: [input] }) => new URL(String(input)))
    .filter((url) => url.pathname.endsWith("/videos"));
  assert.equal(lookups.length, 2);
  assert.ok(lookups.every((url) => url.searchParams.get("id")!.split(",").length <= 50));
  assert.ok(feed.items.every((item) => item.durationSeconds > 180));
});

test("rejects short videos, hidden drama and Shorts metadata, and unplayable results", async (t) => {
  const f = setup(t);
  const itemId = (id: number) => searchItem(id, "").id.videoId;
  f.details.set(itemId(1), { duration: "PT2M59S" });
  f.details.set(itemId(2), { duration: "PT3M" });
  f.details.set(itemId(3), { duration: "PT3M1S" });
  f.details.set(itemId(4), { duration: "PT1H2M3S" });
  f.details.set(itemId(5), { tags: ["AI드라마"] });
  f.details.set(itemId(6), { description: "AI 기술 시연으로 만든 드라마" });
  f.details.set(itemId(7), { tags: ["shorts"] });
  f.details.set(itemId(8), { description: "AI model demonstration #shorts" });
  f.details.set(itemId(9), { title: "AI drama demonstration" });
  f.details.set(itemId(10), { duration: "invalid" });
  f.details.set(itemId(11), { embeddable: false });
  f.details.set(itemId(12), { privacyStatus: "private" });
  f.details.set(itemId(13), null);
  f.fetch.mock.mockImplementation(async (input: Parameters<typeof globalThis.fetch>[0]) =>
    f.respond(input, Array.from({ length: 13 }, (_, index) =>
      searchItem(index + 1, `AI model technical demo ${index + 1}`))));
  const feed = await f.service.getFeed();
  assert.deepEqual(feed.items.map((item) => item.id), [itemId(3), itemId(4)]);
  assert.deepEqual(feed.items.map((item) => item.durationSeconds), [181, 3723]);
});

test("classifies humanoid results by content instead of the search query that found them", async (t) => {
  const f = setup(t);
  f.fetch.mock.mockImplementation(async (input: Parameters<typeof globalThis.fetch>[0]) =>
    f.respond(input, [searchItem(1, "Humanoid robot technical demonstration")]));
  const feed = await f.service.getFeed();
  assert.equal(feed.items.length, 1);
  assert.equal(feed.items[0].topic, "humanoid");
});

test("does not mistake law-degree LLM lectures for AI technology", async (t) => {
  const f = setup(t);
  f.fetch.mock.mockImplementation(async (input: Parameters<typeof globalThis.fetch>[0]) =>
    f.respond(input, [
      searchItem(1, "Public International Law for LLM | Lecture 1", "Master of Laws entrance course"),
      searchItem(2, "LLM inference technical lecture", "Transformer inference and tokenization"),
    ]));
  const feed = await f.service.getFeed();
  assert.deepEqual(feed.items.map((item) => item.title), ["LLM inference technical lecture"]);
});
