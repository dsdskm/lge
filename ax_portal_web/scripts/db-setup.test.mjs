import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

async function fixture(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), "portal-db-setup-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "scripts"));
  await mkdir(join(root, "bin"));
  await copyFile(new URL("./db-setup.sh", import.meta.url), join(root, "scripts/db-setup.sh"));
  await copyFile(new URL("../run.sh", import.meta.url), join(root, "run.sh"));
  for (const script of ["kill-port.sh", "apim-host-setup.sh"]) {
    await writeFile(join(root, "scripts", script), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  }
  await writeFile(join(root, "bin/pnpm"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const contents = [
    `POSTGRES_DB=${options.database ?? "custom_portal"}`,
    "POSTGRES_USER=custom_user",
    `POSTGRES_PASSWORD='${options.password ?? "test $password # value"}'`,
    "POSTGRES_PORT=45120",
    "",
  ].join("\n");
  await writeFile(join(root, ".env"), contents);
  const log = join(root, "docker.jsonl");
  await writeFile(join(root, "bin/docker"), `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(process.env.MOCK_LOG, JSON.stringify({
  args,
  database: process.env.POSTGRES_DB,
  user: process.env.POSTGRES_USER,
  port: process.env.POSTGRES_PORT,
  passwordMatches: process.env.POSTGRES_PASSWORD === "test $password # value",
}) + "\\n");
if (args.includes("config") && process.env.MOCK_CONFIG_FAIL) process.exit(1);
if (args[0] === "exec" && process.env.MOCK_AUTH_FAIL) process.exit(1);
if (args[0] === "inspect") console.log("healthy");
`, { mode: 0o755 });
  return {
    root,
    contents,
    run(script = "scripts/db-setup.sh", args = [], overrides = {}) {
      return spawnSync("bash", [join(root, script), ...args], {
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${join(root, "bin")}:${process.env.PATH}`,
          POSTGRES_DB: "shell_override",
          POSTGRES_PASSWORD: "shell_override",
          MOCK_LOG: log,
          ...overrides,
        },
      });
    },
    async calls() {
      return (await readFile(log, "utf8")).trim().split("\n").map(JSON.parse);
    },
  };
}

test("direct setup deletes only the portal container and volume, then uses .env without modifying it", async (t) => {
  const f = await fixture(t);
  const result = f.run();
  assert.equal(result.status, 0, result.stderr);
  const calls = await f.calls();
  const deletions = calls.filter(({ args }) => args.includes("rm"));
  assert.deepEqual(deletions.map(({ args }) => args), [
    ["container", "rm", "--force", "ax-portal-postgres"],
    ["volume", "rm", "ax-portal-postgres-data"],
  ]);
  const config = calls.findIndex(({ args }) => args.includes("config"));
  const up = calls.findIndex(({ args }) => args.includes("up"));
  assert.ok(config < calls.indexOf(deletions[0]));
  assert.ok(calls.indexOf(deletions[1]) < up);
  assert.equal(calls[up].database, "custom_portal");
  assert.equal(calls[up].user, "custom_user");
  assert.equal(calls[up].port, "45120");
  assert.equal(calls[up].passwordMatches, true);
  assert.ok(calls.some(({ args }) => args[0] === "exec" && args.includes("psql")));
  assert.equal(await readFile(join(f.root, ".env"), "utf8"), f.contents);
  assert.ok(!result.stdout.includes("test $password"));
});

test("run.sh does not invoke database setup", async (t) => {
  const f = await fixture(t);
  await writeFile(join(f.root, "scripts/db-setup.sh"), "#!/bin/sh\nexit 99\n");
  const result = f.run("run.sh");
  assert.equal(result.status, 0, result.stderr);
  await assert.rejects(f.calls(), { code: "ENOENT" });
});

test("keep-data starts the database without removing existing data", async (t) => {
  const f = await fixture(t);
  const result = f.run("scripts/db-setup.sh", ["--keep-data"]);
  assert.equal(result.status, 0, result.stderr);
  const calls = await f.calls();
  assert.ok(calls.some(({ args }) => args.includes("up")));
  assert.ok(calls.every(({ args }) => !args.includes("rm")));
});

test("invalid .env configuration is rejected before deleting data", async (t) => {
  const f = await fixture(t, { password: "" });
  const result = f.run();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Set POSTGRES_PASSWORD/);
  assert.equal(await readFile(join(f.root, ".env"), "utf8"), f.contents);
});

test("Compose configuration failure prevents deletion", async (t) => {
  const f = await fixture(t);
  const result = f.run("scripts/db-setup.sh", [], { MOCK_CONFIG_FAIL: "1" });
  assert.notEqual(result.status, 0);
  assert.ok((await f.calls()).every(({ args }) => !args.includes("rm")));
});

test("keep-data fails visibly on credential mismatch without deleting data", async (t) => {
  const f = await fixture(t);
  const result = f.run("scripts/db-setup.sh", ["--keep-data"], { MOCK_AUTH_FAIL: "1" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Database authentication failed/);
  assert.ok((await f.calls()).every(({ args }) => !args.includes("rm")));
});
