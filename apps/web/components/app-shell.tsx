"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Sidebar, type Section } from "./sidebar";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const section: Section =
    pathname.startsWith("/workflows") ? "workflows"
      : pathname.startsWith("/agents") ? "agents"
        : pathname.startsWith("/skills") ? "skills"
          : pathname.startsWith("/llm") ? "llm"
          : pathname.startsWith("/runs") ? "runs"
            : "overview";

  return (
    <div className="flex min-h-screen bg-[#f4f5f7]">
      <Sidebar section={section} />
      <main className="min-w-0 flex-1">
        <header className="flex h-16 items-center justify-between border-b border-line bg-white px-7">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-muted">Robotics Lab</span>
            <span className="text-slate-300">/</span>
            <strong>{section === "overview" ? "대시보드" : section}</strong>
          </div>
          <span className="rounded-full border border-line px-3 py-1 text-xs text-slate-500">
            Local
          </span>
        </header>
        <div className="mx-auto max-w-[1400px] p-7">{children}</div>
      </main>
    </div>
  );
}
