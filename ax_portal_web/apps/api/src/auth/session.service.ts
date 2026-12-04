import { Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { AuthUser } from "@workflow/shared";

export type SessionAccount = {
  user: AuthUser;
  sessionVersion: string;
};

type SessionPayload = SessionAccount & {
  expiresAt: number;
};

@Injectable()
export class SessionService {
  private readonly logger = new Logger(SessionService.name);
  private readonly secret: string;

  constructor(private readonly config: ConfigService) {
    const configured = this.config.get<string>("AUTH_SESSION_SECRET");
    this.secret = configured || randomBytes(32).toString("hex");
    if (!configured) {
      this.logger.warn(
        "AUTH_SESSION_SECRET is not configured; sessions will reset when the API restarts.",
      );
    }
  }

  create(account: SessionAccount): { value: string; maxAgeSeconds: number } {
    const maxAgeSeconds = Number(this.config.get("AUTH_SESSION_TTL_SECONDS", "28800"));
    const payload = Buffer.from(
      JSON.stringify({ ...account, expiresAt: Date.now() + maxAgeSeconds * 1000 }),
    ).toString("base64url");
    return {
      value: `${payload}.${this.sign(payload)}`,
      maxAgeSeconds,
    };
  }

  verify(value: string | undefined): SessionAccount {
    if (!value) throw new UnauthorizedException("로그인이 필요합니다.");
    const [payload, signature, extra] = value.split(".");
    if (!payload || !signature || extra) {
      throw new UnauthorizedException("세션이 유효하지 않습니다.");
    }
    const expected = Buffer.from(this.sign(payload));
    const actual = Buffer.from(signature);
    if (
      actual.length !== expected.length ||
      !timingSafeEqual(actual, expected)
    ) {
      throw new UnauthorizedException("세션이 유효하지 않습니다.");
    }
    try {
      const session = JSON.parse(
        Buffer.from(payload, "base64url").toString("utf8"),
      ) as SessionPayload;
      if (
        !session.user ||
        typeof session.user.id !== "string" ||
        typeof session.sessionVersion !== "string" ||
        !session.sessionVersion ||
        typeof session.expiresAt !== "number" ||
        session.expiresAt <= Date.now()
      ) {
        throw new Error("invalid session");
      }
      return { user: session.user, sessionVersion: session.sessionVersion };
    } catch {
      throw new UnauthorizedException("세션이 만료되었습니다.");
    }
  }

  cookieName(): string {
    return this.config.get("AUTH_COOKIE_NAME", "ax_portal_session");
  }

  cookieOptions(maxAgeSeconds: number): {
    httpOnly: boolean;
    secure: boolean;
    sameSite: "lax";
    path: string;
    maxAge: number;
  } {
    return {
      httpOnly: true,
      secure: this.config.get("AUTH_COOKIE_SECURE", "false") === "true",
      sameSite: "lax",
      path: "/",
      maxAge: maxAgeSeconds * 1000,
    };
  }

  private sign(value: string): string {
    return createHmac("sha256", this.secret).update(value).digest("base64url");
  }
}
