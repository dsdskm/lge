import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { clawRewards, type AccountIdentity, type AuthUser, type PortalAccount, type ResourceVisibility } from "@workflow/shared";
import type { PoolClient } from "pg";
import { DatabaseService } from "../database/database.service.js";
import type { SessionAccount } from "./session.service.js";

export const accountColumns = `id, name, mail, department,
  department_code AS "departmentCode", description, role,
  is_active AS "isActive", session_version AS "sessionVersion",
  last_login_at AS "lastLoginAt", created_at AS "createdAt", updated_at AS "updatedAt"`;

export type AccountRow = AuthUser & {
  isActive: boolean;
  sessionVersion: string;
  lastLoginAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

export function isProtectedMaster(user: Pick<AccountIdentity, "id" | "mail">): boolean {
  return user.id.toLowerCase() === "test" || user.mail.toLowerCase() === "kkh.kim@lge.com";
}

export function toAuthUser(row: AuthUser): AuthUser {
  return {
    id: row.id, name: row.name, mail: row.mail, department: row.department,
    departmentCode: row.departmentCode, description: row.description, role: row.role,
  };
}

export function toPortalAccount(row: AccountRow): PortalAccount {
  return {
    ...toAuthUser(row),
    isActive: row.isActive,
    isProtectedMaster: isProtectedMaster(row),
    lastLoginAt: row.lastLoginAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type AuditAction = "create" | "update" | "delete" | "run";

export type OwnedRow = {
  createdById?: string | null;
  visibility?: ResourceVisibility;
};

@Injectable()
export class AccountService {
  constructor(private readonly database: DatabaseService) {}

  async saveLogin(user: AccountIdentity, requestId: string = randomUUID()): Promise<SessionAccount> {
    const { rows } = await this.database.query<AccountRow>(
      `WITH logged_in AS (INSERT INTO portal_users
        (id, name, mail, department, department_code, description, profile, role, last_login_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, NOW())
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         mail = EXCLUDED.mail,
         department = EXCLUDED.department,
         department_code = EXCLUDED.department_code,
         description = EXCLUDED.description,
         profile = EXCLUDED.profile,
         role = CASE WHEN EXCLUDED.role = 'master' THEN 'master' ELSE portal_users.role END,
         last_login_at = NOW(),
         updated_at = NOW()
       WHERE portal_users.is_active = TRUE
       RETURNING ${accountColumns}),
       awarded AS (
         INSERT INTO claw_ledger(event_key, user_id, activity, amount)
         SELECT $9, id, 'login', ${clawRewards.login} FROM logged_in
         ON CONFLICT (event_key) DO NOTHING
       )
       SELECT * FROM logged_in`,
      [
        user.id,
        user.name,
        user.mail,
        user.department,
        user.departmentCode,
        user.description,
        JSON.stringify(user),
        isProtectedMaster(user) ? "master" : "user",
        `login:${user.id}:${requestId}`,
      ],
    );
    const account = rows[0];
    if (!account) throw new ForbiddenException("비활성화된 계정입니다. 관리자에게 문의하세요.");
    return { user: toAuthUser(account), sessionVersion: account.sessionVersion };
  }

  async getSessionUser(account: SessionAccount): Promise<AuthUser> {
    const { rows } = await this.database.query<AccountRow>(
      `SELECT ${accountColumns} FROM portal_users
       WHERE id = $1 AND session_version = $2::uuid AND is_active = TRUE`,
      [account.user.id, account.sessionVersion],
    );
    if (!rows[0]) {
      throw new UnauthorizedException("계정이 변경되었거나 사용할 수 없습니다. 다시 로그인하세요.");
    }
    return toAuthUser(rows[0]);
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
    client: Pick<PoolClient, "query"> = this.database,
  ): Promise<void> {
    await client.query(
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
