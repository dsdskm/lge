import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { resolve } from "node:path";
import { findProjectRoot } from "./project-root.js";
import { PortalModule } from "./portal/portal.module.js";
import { LlmModule } from "./llm/llm.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { APP_GUARD } from "@nestjs/core";
import { AuthGuard } from "./auth/auth.guard.js";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: resolve(findProjectRoot(), ".env"),
    }),
    AuthModule,
    PortalModule,
    LlmModule,
  ],
  providers: [{ provide: APP_GUARD, useExisting: AuthGuard }],
})
export class AppModule {}
