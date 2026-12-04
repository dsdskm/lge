import { Body, Controller, Delete, Get, Header, Param, Patch, Req, UseGuards } from "@nestjs/common";
import { AdminService } from "./admin.service.js";
import { UpdateAccountDto, UpdateChatSettingsDto, UpdateMenuDto } from "./admin.dto.js";
import type { AuthenticatedRequest } from "./auth.guard.js";
import { MasterGuard } from "./master.guard.js";

@Controller("navigation")
export class NavigationController {
  constructor(private readonly admin: AdminService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list() {
    return this.admin.listMenus();
  }
}

@Controller("admin")
@UseGuards(MasterGuard)
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get("accounts")
  @Header("Cache-Control", "no-store")
  listAccounts() {
    return this.admin.listAccounts();
  }

  @Patch("accounts/:id")
  updateAccount(
    @Param("id") id: string, @Body() value: UpdateAccountDto, @Req() request: AuthenticatedRequest,
  ) {
    return this.admin.updateAccount(id, value, request.authUser);
  }

  @Get("llm-runs")
  @Header("Cache-Control", "no-store")
  listLlmRuns() {
    return this.admin.listLlmRuns();
  }

  @Get("chat-settings")
  getChatSettings() {
    return this.admin.getChatSettings();
  }

  @Patch("chat-settings")
  updateChatSettings(@Body() body: UpdateChatSettingsDto, @Req() request: AuthenticatedRequest) {
    return this.admin.updateChatSettings(body, request.authUser);
  }

  @Delete("accounts/:id")
  deleteAccount(@Param("id") id: string, @Req() request: AuthenticatedRequest) {
    return this.admin.deleteAccount(id, request.authUser);
  }

  @Patch("menus/:id")
  updateMenu(
    @Param("id") id: string, @Body() value: UpdateMenuDto, @Req() request: AuthenticatedRequest,
  ) {
    return this.admin.updateMenu(id, value.visible, request.authUser);
  }
}
