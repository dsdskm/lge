import {
  CanActivate,
  ExecutionContext,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import type { AuthUser } from "@workflow/shared";
import { IS_PUBLIC_KEY } from "./public.decorator.js";
import { SessionService } from "./session.service.js";

export type AuthenticatedRequest = Request & { authUser: AuthUser };

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    request.authUser = this.sessions.verify(
      this.readCookie(request.headers.cookie, this.sessions.cookieName()),
    );
    return true;
  }

  private readCookie(header: string | undefined, name: string): string | undefined {
    if (!header) return undefined;
    const prefix = `${name}=`;
    const item = header
      .split(";")
      .map((value) => value.trim())
      .find((value) => value.startsWith(prefix));
    return item ? decodeURIComponent(item.slice(prefix.length)) : undefined;
  }
}
