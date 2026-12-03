"use client";

import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import type { AuthUser } from "@workflow/shared";
import { Sidebar, type Section } from "./sidebar";
import { apiRequest } from "../lib/api";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(pathname !== "/login");
  const [loggingOut, setLoggingOut] = useState(false);
  const section: Section =
    pathname.startsWith("/contents") ? "contents"
      : pathname.startsWith("/workflows") ? "workflows"
      : pathname.startsWith("/agents") ? "agents"
        : pathname.startsWith("/skills") ? "skills"
          : pathname.startsWith("/tools") ? "tools"
          : pathname.startsWith("/llm") ? "llm"
          : pathname.startsWith("/runs") ? "runs"
            : "overview";

  useEffect(() => {
    if (pathname === "/login") {
      setChecking(false);
      return;
    }
    let active = true;
    setChecking(true);
    apiRequest<{ user: AuthUser }>("/api/auth/me")
      .then(({ user: currentUser }) => {
        if (active) setUser(currentUser);
      })
      .catch(() => {
        if (active) router.replace("/login");
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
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

  if (checking || !user) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f4f5f7]">
        <div className="text-sm text-muted">로그인 상태를 확인하는 중...</div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#f4f5f7]">
      <Sidebar section={section} />
      <main className="min-w-0 flex-1">
        <header className="flex h-16 items-center justify-between border-b border-line bg-white px-7">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted">Robotics Lab AX Portal</span>
            <span className="text-slate-300">/</span>
            <strong>{section === "overview" ? "대시보드" : section === "contents" ? "Contents" : section === "tools" ? "Tools" : section}</strong>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-xs font-semibold text-slate-700">{user.name}</div>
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
        <div className="mx-auto max-w-[1400px] p-7">{children}</div>
      </main>
    </div>
  );
}
