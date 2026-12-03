import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { LdapAuthService } from "./ldap-auth.service.js";
import { SessionService } from "./session.service.js";

describe("AD authentication", () => {
  test("supports the fixed local development account", async () => {
    const service = new LdapAuthService(new ConfigService());
    const result = await service.authenticate("test", "test");
    assert.equal(result.user.id, "test");
    assert.equal(result.user.mail, "test@lge.com");
  });

  test("signs and verifies a user session", () => {
    const sessions = new SessionService(
      new ConfigService({
        AUTH_SESSION_SECRET: "test-session-secret",
        AUTH_SESSION_TTL_SECONDS: "60",
      }),
    );
    const created = sessions.create({
      id: "test",
      name: "Test User",
      mail: "test@lge.com",
      department: "TEST",
      departmentCode: "",
      description: "",
    });
    const verified = sessions.verify(created.value);
    assert.equal(verified.id, "test");
    assert.equal(created.maxAgeSeconds, 60);
  });

  test("rejects a modified session cookie", () => {
    const sessions = new SessionService(
      new ConfigService({ AUTH_SESSION_SECRET: "test-session-secret" }),
    );
    const created = sessions.create({
      id: "test",
      name: "Test User",
      mail: "test@lge.com",
      department: "TEST",
      departmentCode: "",
      description: "",
    });
    assert.throws(
      () => sessions.verify(`${created.value}x`),
      UnauthorizedException,
    );
  });
});
