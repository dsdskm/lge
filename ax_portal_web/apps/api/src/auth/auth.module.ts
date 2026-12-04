import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller.js";
import { AuthGuard } from "./auth.guard.js";
import { LdapAuthService } from "./ldap-auth.service.js";
import { SessionService } from "./session.service.js";
import { DatabaseModule } from "../database/database.module.js";
import { AccountService } from "./account.service.js";
import { AdminController, NavigationController } from "./admin.controller.js";
import { AdminService } from "./admin.service.js";
import { MasterGuard } from "./master.guard.js";
import { ClawService } from "./claw.service.js";

@Module({
  imports: [DatabaseModule],
  controllers: [AuthController, AdminController, NavigationController],
  providers: [LdapAuthService, SessionService, AuthGuard, AccountService, AdminService, MasterGuard, ClawService],
  exports: [SessionService, AuthGuard, AccountService, AdminService, ClawService],
})
export class AuthModule {}
