import {
  Body,
  Controller,
  Get,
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

@Controller("auth")
export class AuthController {
  constructor(
    private readonly ldap: LdapAuthService,
    private readonly sessions: SessionService,
    private readonly accounts: AccountService,
  ) {}

  @Public()
  @Post("login")
  async login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ user: AuthUser }> {
    const { user } = await this.ldap.authenticate(body.username, body.password);
    await this.accounts.saveLogin(user);
    const session = this.sessions.create(user);
    response.cookie(
      this.sessions.cookieName(),
      session.value,
      this.sessions.cookieOptions(session.maxAgeSeconds),
    );
    return { user };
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
  me(@Req() request: AuthenticatedRequest): { user: AuthUser } {
    return { user: request.authUser };
  }
}
