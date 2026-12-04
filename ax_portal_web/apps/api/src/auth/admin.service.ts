import {
  BadRequestException, ForbiddenException, Injectable, InternalServerErrorException, NotFoundException,
} from "@nestjs/common";
import { portalNavigation, type AuthUser, type PortalAccount, type PortalMenu } from "@workflow/shared";
import type { PoolClient } from "pg";
import { DatabaseService } from "../database/database.service.js";
import {
  AccountService, accountColumns, isProtectedMaster, toPortalAccount, type AccountRow,
} from "./account.service.js";
import type { UpdateAccountDto, UpdateChatSettingsDto } from "./admin.dto.js";

export interface PortalChatSettings {
  enabled: boolean;
  searchCatalog: boolean;
  welcomeMessage: string;
  systemInstructions: string;
  modelPreference: "auto" | "claude" | "azure";
}

@Injectable()
export class AdminService {
  constructor(
    private readonly database: DatabaseService,
    private readonly accounts: AccountService,
  ) {}

  async listAccounts(): Promise<PortalAccount[]> {
    const { rows } = await this.database.query<AccountRow>(
      `SELECT ${accountColumns} FROM portal_users ORDER BY created_at, id`,
    );
    return rows.map(toPortalAccount);
  }

  async listLlmRuns(limit = 200) {
    const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 1000);
    const { rows } = await this.database.query(
      `SELECT id, resource_id AS "resourceId", actor_id AS "actorId",
              actor_profile AS "actorProfile", resource_snapshot AS "snapshot",
              created_at AS "createdAt"
       FROM audit_logs
       WHERE resource_type = 'llm-run'
       ORDER BY created_at DESC
       LIMIT $1`,
      [safeLimit],
    );
    return rows;
  }

  async getChatSettings(): Promise<PortalChatSettings> {
    const { rows } = await this.database.query<PortalChatSettings>(
      `SELECT enabled, search_catalog AS "searchCatalog", welcome_message AS "welcomeMessage",
              system_instructions AS "systemInstructions", model_preference AS "modelPreference"
       FROM portal_chat_settings WHERE id = 'default'`,
    );
    return rows[0] ?? {
      enabled: true,
      searchCatalog: true,
      welcomeMessage: "안녕하세요. 포털 정보를 기준으로 안내해 드릴게요.",
      systemInstructions: "당신은 Robotics Lab Portal 안내 및 설계 도우미입니다. 포털에 제공된 정보와 등록 자산만 근거로 답변하고 외부 검색이나 추측을 사용하지 마세요.",
      modelPreference: "auto",
    };
  }

  async updateChatSettings(
    value: UpdateChatSettingsDto,
    actor: AuthUser,
  ): Promise<PortalChatSettings> {
    if (
      value.enabled === undefined &&
      value.searchCatalog === undefined &&
      value.welcomeMessage === undefined &&
      value.systemInstructions === undefined &&
      value.modelPreference === undefined
    ) {
      throw new BadRequestException("변경할 챗봇 설정을 지정하세요.");
    }
    const settings = await this.database.query<PortalChatSettings>(
      `UPDATE portal_chat_settings
       SET enabled = COALESCE($1, enabled),
           search_catalog = COALESCE($2, search_catalog),
           welcome_message = COALESCE($3, welcome_message),
           system_instructions = COALESCE($4, system_instructions),
           model_preference = COALESCE($5, model_preference),
           updated_at = NOW()
       WHERE id = 'default'
       RETURNING enabled, search_catalog AS "searchCatalog", welcome_message AS "welcomeMessage",
                 system_instructions AS "systemInstructions", model_preference AS "modelPreference"`,
      [value.enabled, value.searchCatalog, value.welcomeMessage?.trim(),
        value.systemInstructions?.trim(), value.modelPreference],
    );
    const updated = settings.rows[0]!;
    await this.accounts.audit(actor, "portal-chat-settings", "default", "update", updated);
    return updated;
  }

  async updateAccount(id: string, value: UpdateAccountDto, actor: AuthUser): Promise<PortalAccount> {
    if (value.role === undefined && value.isActive === undefined) {
      throw new BadRequestException("변경할 권한 또는 계정 상태를 지정하세요.");
    }
    return this.transaction(async (client) => {
      const current = await this.lockAccount(client, id);
      if (isProtectedMaster(current) && (value.role === "user" || value.isActive === false)) {
        throw new ForbiddenException("지정된 마스터 계정은 강등하거나 비활성화할 수 없습니다.");
      }
      if (actor.id === id && (value.role === "user" || value.isActive === false)) {
        throw new ForbiddenException("현재 로그인한 계정의 권한을 낮추거나 비활성화할 수 없습니다.");
      }
      const { rows } = await client.query<AccountRow>(
        `UPDATE portal_users SET role = COALESCE($2, role),
          session_version = CASE WHEN $3::boolean IS NOT NULL AND is_active <> $3
            THEN gen_random_uuid() ELSE session_version END,
          is_active = COALESCE($3, is_active), updated_at = NOW()
         WHERE id = $1 RETURNING ${accountColumns}`,
        [id, value.role, value.isActive],
      );
      const updated = toPortalAccount(rows[0]!);
      await this.accounts.audit(actor, "account", id, "update", updated, client);
      return updated;
    });
  }

  async deleteAccount(id: string, actor: AuthUser): Promise<{ deleted: true }> {
    return this.transaction(async (client) => {
      const current = await this.lockAccount(client, id);
      if (isProtectedMaster(current) || actor.id === id) {
        throw new ForbiddenException("지정된 마스터 계정과 현재 로그인한 계정은 삭제할 수 없습니다.");
      }
      await client.query("DELETE FROM portal_users WHERE id = $1", [id]);
      await this.accounts.audit(actor, "account", id, "delete", toPortalAccount(current), client);
      return { deleted: true };
    });
  }

  async listMenus(): Promise<PortalMenu[]> {
    const { rows } = await this.database.query<{ id: string; visible: boolean }>(
      "SELECT id, visible FROM portal_menu_settings",
    );
    return portalNavigation.map((item) => {
      const setting = rows.find((row) => row.id === item.id);
      if (!setting) throw new InternalServerErrorException(`메뉴 설정이 없습니다: ${item.id}`);
      return { ...item, visible: setting.visible };
    });
  }

  async updateMenu(id: string, visible: boolean, actor: AuthUser): Promise<PortalMenu[]> {
    if (!portalNavigation.some((item) => item.id === id)) {
      throw new NotFoundException("관리할 수 없는 메뉴입니다.");
    }
    await this.transaction(async (client) => {
      const result = await client.query(
        "UPDATE portal_menu_settings SET visible = $2, updated_at = NOW() WHERE id = $1",
        [id, visible],
      );
      if (!result.rowCount) throw new NotFoundException("메뉴 설정을 찾을 수 없습니다.");
      await this.accounts.audit(actor, "menu", id, "update", { visible }, client);
    });
    return this.listMenus();
  }

  private async lockAccount(client: PoolClient, id: string): Promise<AccountRow> {
    const { rows } = await client.query<AccountRow>(
      `SELECT ${accountColumns} FROM portal_users WHERE id = $1 FOR UPDATE`, [id],
    );
    if (!rows[0]) throw new NotFoundException("계정을 찾을 수 없습니다.");
    return rows[0];
  }

  private async transaction<T>(action: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.database.connect();
    try {
      await client.query("BEGIN");
      const result = await action(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
