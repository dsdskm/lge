import { Injectable } from "@nestjs/common";
import type { ClawEntry, ClawHistory } from "@workflow/shared";
import type { PoolClient } from "pg";
import { DatabaseService } from "../database/database.service.js";

@Injectable()
export class ClawService {
  constructor(private readonly database: DatabaseService) {}

  async balance(userId: string, client: Pick<PoolClient, "query"> = this.database): Promise<number> {
    const { rows } = await client.query<{ balance: string }>(
      "SELECT COALESCE(SUM(amount), 0)::text AS balance FROM claw_ledger WHERE user_id = $1",
      [userId],
    );
    return Number(rows[0]!.balance);
  }

  async history(userId: string, page: number): Promise<ClawHistory> {
    const pageSize = 20;
    const [balance, entries, count] = await Promise.all([
      this.balance(userId),
      this.database.query<ClawEntry>(
        `SELECT event_key AS "eventKey", activity, amount, created_at AS "createdAt"
         FROM claw_ledger WHERE user_id = $1
         ORDER BY created_at DESC, event_key LIMIT $2 OFFSET $3`,
        [userId, pageSize, (page - 1) * pageSize],
      ),
      this.database.query<{ total: number }>(
        "SELECT COUNT(*)::int AS total FROM claw_ledger WHERE user_id = $1", [userId],
      ),
    ]);
    return { balance, items: entries.rows, total: count.rows[0]!.total, page, pageSize };
  }
}
