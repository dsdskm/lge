import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller.js";
import { AuthGuard } from "./auth.guard.js";
import { LdapAuthService } from "./ldap-auth.service.js";
import { SessionService } from "./session.service.js";
import { DatabaseModule } from "../database/database.module.js";
import { AccountService } from "./account.service.js";

@Module({
  imports: [DatabaseModule],
  controllers: [AuthController],
  providers: [LdapAuthService, SessionService, AuthGuard, AccountService],
  exports: [SessionService, AuthGuard, AccountService],
})
export class AuthModule {}
