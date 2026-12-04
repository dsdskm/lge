import {
  Body,
  Controller,
  Get,
  Header,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import type { Response } from "express";
import type { AuthUser } from "@workflow/shared";
import { LdapAuthService } from "./ldap-auth.service.js";
import { SessionService } from "./session.service.js";
import { Public } from "./public.decorator.js";
import { LoginDto } from "./login.dto.js";
import type { AuthenticatedRequest } from "./auth.guard.js";
import { AccountService } from "./account.service.js";
import { ClawService } from "./claw.service.js";
import { IdempotencyKey } from "./idempotency-key.decorator.js";

@Controller("auth")
export class AuthController {
  constructor(
    private readonly ldap: LdapAuthService,
    private readonly sessions: SessionService,
    private readonly accounts: AccountService,
    private readonly claw: ClawService,
  ) {}

  @Public()
  @Post("login")
  async login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) response: Response,
    @IdempotencyKey() requestId?: string,
  ): Promise<{ user: AuthUser }> {
    const { user } = await this.ldap.authenticate(body.username, body.password);
    const account = await this.accounts.saveLogin(user, requestId);
    const session = this.sessions.create(account);
    response.cookie(
      this.sessions.cookieName(),
      session.value,
      this.sessions.cookieOptions(session.maxAgeSeconds),
    );
    return { user: account.user };
  }

  @Post("logout")
  logout(@Res({ passthrough: true }) response: Response): { ok: true } {
    response.clearCookie(this.sessions.cookieName(), {
      httpOnly: true,
      secure: this.sessions.cookieOptions(0).secure,
      sameSite: "lax",
      path: "/",
    });
    return { ok: true };
  }

  @Get("me")
  @Header("Cache-Control", "no-store")
  async me(@Req() request: AuthenticatedRequest): Promise<{ user: AuthUser; clawBalance: number }> {
    return { user: request.authUser, clawBalance: await this.claw.balance(request.authUser.id) };
  }
}
