import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { LdapAuthService } from "./ldap-auth.service.js";
import { SessionService } from "./session.service.js";
import { testAccount } from "./test-account.js";
import { AccountService, isProtectedMaster } from "./account.service.js";
import { DatabaseService } from "../database/database.service.js";
import { AuthGuard } from "./auth.guard.js";
import { MasterGuard } from "./master.guard.js";
import { Reflector } from "@nestjs/core";
import { ExecutionContextHost } from "@nestjs/core/helpers/execution-context-host.js";
import { AdminService } from "./admin.service.js";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { UpdateAccountDto, UpdateMenuDto } from "./admin.dto.js";

describe("AD authentication", () => {
  test("supports the fixed local development account", async () => {
    const service = new LdapAuthService(new ConfigService());
    const result = await service.authenticate("test", "test");
    assert.equal(result.user.id, "test");
    assert.equal(result.user.mail, "test@lge.com");
  });

  test("login persists authenticated profiles and returns the role from the database", async (t) => {
    const database = new DatabaseService(new ConfigService());
    t.after(() => database.end());
    const accounts = new AccountService(database);
    const { role: _role, ...identity } = { ...testAccount, id: "ordinary", mail: "ordinary@example.test" };
    const row = { ...identity, role: "master",
      sessionVersion: "a1d24a70-1111-4444-8888-012345678901", isActive: true };
    const query = t.mock.method(database, "query", async (_sql: string, _values?: unknown[]) => ({ rows: [row] }));
    const session = await accounts.saveLogin(identity);
    assert.equal(session.user.role, "master");
    assert.equal(session.sessionVersion, row.sessionVersion);
    const values = query.mock.calls[0]!.arguments[1];
    assert.ok(values);
    assert.equal(values[7], "user");
    query.mock.mockImplementation(async () => ({ rows: [] }));
    await assert.rejects(accounts.saveLogin(testAccount), ForbiddenException);
  });

  test("only the requested bootstrap identities are protected masters", () => {
    assert.equal(isProtectedMaster({ id: "Test", mail: "" }), true);
    assert.equal(isProtectedMaster({ id: "other", mail: "KKH.KIM@LGE.COM" }), true);
    assert.equal(isProtectedMaster({ id: "kkh.kim", mail: "kkh.kim@example.test" }), false);
  });

  test("the auth guard resolves current database permissions instead of trusting the cookie role", async (t) => {
    const database = new DatabaseService(new ConfigService());
    t.after(() => database.end());
    const sessions = new SessionService(new ConfigService({ AUTH_SESSION_SECRET: "test-session-secret" }));
    const accounts = new AccountService(database);
    const session = { user: testAccount, sessionVersion: "a1d24a70-1111-4444-8888-012345678901" };
    const cookie = sessions.create(session).value;
    const request = { headers: { cookie: `${sessions.cookieName()}=${cookie}` }, authUser: testAccount };
    const context = new ExecutionContextHost([request], AuthGuard, () => undefined);
    const lookup = t.mock.method(database, "query", async () => ({ rows: [{ ...testAccount, role: "user" }] }));
    const guard = new AuthGuard(new Reflector(), sessions, accounts);
    assert.equal(await guard.canActivate(context), true);
    assert.equal(request.authUser.role, "user");
    assert.throws(() => new MasterGuard().canActivate(context), ForbiddenException);
    lookup.mock.mockImplementation(async () => ({ rows: [] }));
    await assert.rejects(guard.canActivate(context), UnauthorizedException);
  });

  test("protected master mutations roll back without changing or deleting an account", async (t) => {
    const database = new DatabaseService(new ConfigService());
    t.after(() => database.end());
    const statements: string[] = [];
    t.mock.method(database, "connect", async () => ({
      query: async (sql: string) => {
        statements.push(sql);
        return { rows: sql.includes("FOR UPDATE") ? [testAccount] : [] };
      },
      release: () => undefined,
    }));
    const service = new AdminService(database, new AccountService(database));
    await assert.rejects(service.updateAccount("test", { role: "user" }, testAccount), ForbiddenException);
    await assert.rejects(service.updateAccount("test", { isActive: false }, testAccount), ForbiddenException);
    await assert.rejects(service.deleteAccount("test", testAccount), ForbiddenException);
    assert.equal(statements.filter((sql) => sql === "ROLLBACK").length, 3);
    assert.equal(statements.some((sql) => sql.startsWith("UPDATE") || sql.startsWith("DELETE")), false);
  });

  test("account and menu updates reject invalid roles, null values and string booleans", async () => {
    for (const body of [{ role: "admin" }, { role: null }, { isActive: null }, { isActive: "false" }]) {
      assert.ok((await validate(plainToInstance(UpdateAccountDto, body))).length);
    }
    assert.ok((await validate(plainToInstance(UpdateMenuDto, { visible: "false" }))).length);
    assert.deepEqual(await validate(plainToInstance(UpdateAccountDto, { role: "user", isActive: false })), []);
  });

  test("signs and verifies a user session", () => {
    const sessions = new SessionService(
      new ConfigService({
        AUTH_SESSION_SECRET: "test-session-secret",
        AUTH_SESSION_TTL_SECONDS: "60",
      }),
    );
    const created = sessions.create({ user: {
      id: "test",
      name: "Test User",
      mail: "test@lge.com",
      department: "TEST",
      departmentCode: "",
      description: "",
      role: "master",
    }, sessionVersion: "a1d24a70-1111-4444-8888-012345678901" });
    const verified = sessions.verify(created.value);
    assert.equal(verified.user.id, "test");
    assert.equal(created.maxAgeSeconds, 60);
  });

  test("rejects a modified session cookie", () => {
    const sessions = new SessionService(
      new ConfigService({ AUTH_SESSION_SECRET: "test-session-secret" }),
    );
    const created = sessions.create({
      user: testAccount, sessionVersion: "a1d24a70-1111-4444-8888-012345678901",
    });
    assert.throws(
      () => sessions.verify(`${created.value}x`),
      UnauthorizedException,
    );
  });
});
