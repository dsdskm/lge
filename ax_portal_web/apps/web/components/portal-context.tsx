"use client";

import { createContext, useContext } from "react";
import type { AuthUser, PortalMenu } from "@workflow/shared";

export const PortalContext = createContext<{
  user: AuthUser;
  menus: PortalMenu[];
  setMenus: (menus: PortalMenu[]) => void;
  clawBalance: number;
  setClawBalance: (balance: number) => void;
} | null>(null);

export function usePortalSession() {
  const session = useContext(PortalContext);
  if (!session) throw new Error("로그인한 포털 화면에서만 사용할 수 있습니다.");
  return session;
}
