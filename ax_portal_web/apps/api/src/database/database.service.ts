import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Pool } from "pg";
import { databaseSchema } from "./database.schema.js";
import { testAccount } from "../auth/test-account.js";
import { portalNavigation } from "@workflow/shared";

@Injectable()
export class DatabaseService extends Pool implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);

  constructor(private readonly config: ConfigService) {
    super({
      host: config.get("POSTGRES_HOST", "127.0.0.1"),
      port: Number(config.get("POSTGRES_PORT", "5432")),
      database: config.get("POSTGRES_DB", "workflow_portal"),
      user: config.get("POSTGRES_USER") || process.env.USER,
      password: config.get("POSTGRES_PASSWORD") || undefined,
      connectionTimeoutMillis: 5000,
      max: 10,
    });

    this.on("error", (error: Error) => {
      this.logger.error("Unexpected PostgreSQL pool error", error.stack);
    });
  }

  async onModuleInit(): Promise<void> {
    const client = await this.connect();
    try {
      await client.query("BEGIN");
      await client.query(databaseSchema);
      await client.query(
        `INSERT INTO portal_users
          (id, name, mail, department, department_code, description, profile, role)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'master')
         ON CONFLICT (id) DO NOTHING`,
        [
          testAccount.id,
          testAccount.name,
          testAccount.mail,
          testAccount.department,
          testAccount.departmentCode,
          testAccount.description,
          JSON.stringify(testAccount),
        ],
      );
      await client.query(
        `INSERT INTO portal_menu_settings (id)
         SELECT UNNEST($1::text[]) ON CONFLICT (id) DO NOTHING`,
        [portalNavigation.map((item) => item.id)],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.end();
  }
}
