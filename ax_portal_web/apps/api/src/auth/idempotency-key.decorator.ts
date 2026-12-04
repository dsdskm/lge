import { BadRequestException, createParamDecorator, type ExecutionContext } from "@nestjs/common";
import { isUUID } from "class-validator";
import type { AuthenticatedRequest } from "./auth.guard.js";

export const IdempotencyKey = createParamDecorator((_data: unknown, context: ExecutionContext): string | undefined => {
  const key = context.switchToHttp().getRequest<AuthenticatedRequest>().headers["idempotency-key"];
  if (key === undefined) return undefined;
  if (typeof key !== "string" || !isUUID(key)) throw new BadRequestException("Idempotency-Key must be a UUID.");
  return key;
});
