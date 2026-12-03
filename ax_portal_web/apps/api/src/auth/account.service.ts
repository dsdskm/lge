import {
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { AuthUser, ResourceVisibility } from "@workflow/shared";
import { DatabaseService } from "../database/database.service.js";

export type AuditAction = "create" | "update" | "delete" | "run";

export type OwnedRow = {
  createdById?: string | null;
  visibility?: ResourceVisibility;
};

@Injectable()
export class AccountService {
  constructor(private readonly database: DatabaseService) {}

  async saveLogin(user: AuthUser): Promise<void> {
    await this.database.query(
      `INSERT INTO portal_users
        (id, name, mail, department, department_code, description, profile, last_login_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         mail = EXCLUDED.mail,
         department = EXCLUDED.department,
         department_code = EXCLUDED.department_code,
         description = EXCLUDED.description,
         profile = EXCLUDED.profile,
         last_login_at = NOW(),
         updated_at = NOW()`,
      [
        user.id,
        user.name,
        user.mail,
        user.department,
        user.departmentCode,
        user.description,
        JSON.stringify(user),
      ],
    );
  }

  canRead(user: AuthUser, row: OwnedRow): boolean {
    return (row.visibility ?? "public") === "public" || row.createdById === user.id;
  }

  assertOwner(user: AuthUser, row: OwnedRow, resourceName: string): void {
    if (row.createdById != null && row.createdById !== user.id) {
      throw new ForbiddenException(`${resourceName} can only be changed by its owner.`);
    }
  }

  async audit(
    actor: AuthUser,
    resourceType: string,
    resourceId: string,
    action: AuditAction,
    snapshot?: unknown,
  ): Promise<void> {
    await this.database.query(
      `INSERT INTO audit_logs
        (id, resource_type, resource_id, action, actor_id, actor_profile, resource_snapshot)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb)`,
      [
        randomUUID(),
        resourceType,
        resourceId,
        action,
        actor.id,
        JSON.stringify(actor),
        snapshot === undefined ? null : JSON.stringify(snapshot),
      ],
    );
  }
}
