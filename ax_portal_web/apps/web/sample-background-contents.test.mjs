import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

test("sample news and videos have distinct content and media", async () => {
  const { items } = JSON.parse(
    await readFile(new URL("./public/sample_background_contents.json", import.meta.url), "utf8"),
  );
  assert.ok(items.some((item) => item.type === "news"));
  assert.ok(items.some((item) => item.type === "video"));
  for (const field of ["id", "title", "summary", "imageUrl", "linkUrl"]) {
    const values = items.map((item) => item[field]);
    assert.ok(values.every((value) => typeof value === "string" && value.length > 0));
    assert.equal(new Set(values).size, items.length, `duplicate ${field}`);
  }
  const videos = items.filter((item) => item.type === "video");
  assert.ok(videos.every((item) => typeof item.videoUrl === "string" && item.videoUrl.length > 0));
  assert.equal(new Set(videos.map((item) => item.videoUrl)).size, videos.length);
});
