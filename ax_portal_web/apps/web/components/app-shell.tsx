"use client";

import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { AuthUser, PortalMenu } from "@workflow/shared";
import { Sidebar, type Section } from "./sidebar";
import { ApiError, apiRequest } from "../lib/api";
import { PortalContext } from "./portal-context";
import { PortalChat } from "./portal-chat";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(pathname !== "/login");
  const [loggingOut, setLoggingOut] = useState(false);
  const [menus, setMenus] = useState<PortalMenu[]>([]);
  const menuRevision = useRef(0);
  const [clawBalance, setClawBalance] = useState(0);
  const clawRevision = useRef(0);
  const updateClawBalance = useCallback((balance: number) => {
    clawRevision.current += 1;
    setClawBalance((current) => Math.max(current, balance));
  }, []);
  const [error, setError] = useState("");
  const section: Section =
    pathname.startsWith("/admin") ? "admin"
      : pathname.startsWith("/claw") ? "claw"
      : pathname.startsWith("/board") ? "board"
      : pathname.startsWith("/workspace") ? "workspace"
      : pathname.startsWith("/contents") ? "contents"
      : pathname.startsWith("/workflows") ? "workflows"
      : pathname.startsWith("/agents") ? "agents"
        : pathname.startsWith("/skills") ? "skills"
          : pathname.startsWith("/tools") ? "tools"
          : pathname.startsWith("/data") ? "data"
          : pathname.startsWith("/llm") ? "llm"
          : "overview";

  useEffect(() => {
    if (pathname === "/login") {
      setChecking(false);
      return;
    }
    let active = true;
    const load = async () => {
      const revision = menuRevision.current;
      const balanceRevision = clawRevision.current;
      try {
        const [session, navigation] = await Promise.all([
          apiRequest<{ user: AuthUser; clawBalance: number }>("/api/auth/me"),
          apiRequest<PortalMenu[]>("/api/navigation"),
        ]);
        if (active) {
          setUser(session.user);
          if (revision === menuRevision.current) setMenus(navigation);
          if (balanceRevision === clawRevision.current) setClawBalance(session.clawBalance);
          setError("");
        }
      } catch (reason) {
        if (!active) return;
        if (reason instanceof ApiError && (reason.status === 401 || reason.status === 403)) {
          setUser(null);
          router.replace("/login");
        } else {
          setError(reason instanceof Error ? reason.message : "포털 정보를 불러오지 못했습니다.");
        }
      } finally {
        if (active) setChecking(false);
      }
    };
    setChecking(true);
    void load();
    window.addEventListener("focus", load);
    return () => {
      active = false;
      window.removeEventListener("focus", load);
    };
  }, [pathname, router]);

  const logout = async () => {
    setLoggingOut(true);
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
      setUser(null);
      router.replace("/login");
    } finally {
      setLoggingOut(false);
    }
  };

  if (pathname === "/login") return <>{children}</>;

  if (error) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="text-center">
          <p className="mb-4 text-sm text-red-700" role="alert">{error}</p>
          <button className="rounded-lg border px-4 py-2 text-sm" onClick={() => window.location.reload()}>다시 시도</button>
        </div>
      </div>
    );
  }

  if (checking || !user) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f4f5f7]">
        <div className="text-sm text-muted">로그인 상태를 확인하는 중...</div>
      </div>
    );
  }

  return (
    <PortalContext.Provider value={{ user, menus, clawBalance, setClawBalance: updateClawBalance, setMenus: (value) => {
      menuRevision.current += 1;
      setMenus(value);
    } }}>
    <div className="flex min-h-screen bg-[#f4f5f7]">
      <Sidebar section={section} menus={menus} isMaster={user.role === "master"} />
      <main className="min-w-0 flex-1">
        <header className="flex h-16 items-center justify-between border-b border-line bg-white px-7">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted">Robotics Lab Portal</span>
            <span className="text-slate-300">/</span>
            <strong>{section === "admin" ? "관리자" : section === "claw" ? "클로" : menus.find((item) => item.id === section)?.label ?? section}</strong>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/claw" className="shrink-0 rounded-full bg-[#f0eefc] px-3 py-1.5 text-xs font-bold text-primary" aria-label={`내 클로 ${clawBalance.toLocaleString("ko-KR")}클로, 적립 내역 보기`}>
              {clawBalance.toLocaleString("ko-KR")} 클로
            </Link>
            <div className="text-right">
              <div className="text-xs font-semibold text-slate-700">{user.name} · {user.role === "master" ? "마스터" : "일반"}</div>
              <div className="text-[10px] text-muted">
                {user.department || user.id}
              </div>
            </div>
            <button
              className="rounded-full border border-line px-3 py-1 text-xs text-slate-500 hover:bg-slate-50"
              disabled={loggingOut}
              onClick={() => void logout()}
              type="button"
            >
              {loggingOut ? "로그아웃 중..." : "로그아웃"}
            </button>
          </div>
        </header>
        <div className="mx-auto max-w-[1400px] p-7">
          {section === "admin" && user.role !== "master"
            ? <p className="text-sm text-red-700" role="alert">마스터만 관리자 화면에 접근할 수 있습니다.</p>
            : children}
        </div>
      </main>
      <PortalChat />
    </div>
    </PortalContext.Provider>
  );
}
