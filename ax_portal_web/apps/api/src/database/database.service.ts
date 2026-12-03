import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Pool } from "pg";
import { databaseSchema } from "./database.schema.js";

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
