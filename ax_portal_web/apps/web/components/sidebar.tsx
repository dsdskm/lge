"use client";

import Link from "next/link";
import type { PortalMenu, PortalMenuId } from "@workflow/shared";

export type Section = PortalMenuId | "admin" | "claw";

export function Sidebar({
  section,
  menus,
  isMaster,
}: {
  section: Section;
  menus: PortalMenu[];
  isMaster: boolean;
}) {
  const navigation = [
    ...menus.filter((item) => item.visible && item.id !== "llm"),
    ...(isMaster ? [{ id: "admin", href: "/admin", label: "관리자" }] : []),
  ];
  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-line bg-white px-4 py-5">
      <div className="flex items-center gap-2 px-2 pb-7">
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-sm font-bold text-white">
          R
        </div>
        <div>
          <strong className="block text-sm">Robotics Lab</strong>
          <strong className="block text-sm">Portal</strong>
        </div>
      </div>
      <nav className="grid gap-1" aria-label="메인 메뉴">
        {navigation.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className={`rounded-lg px-3 py-2.5 text-left text-sm ${
              section === item.id
                ? "bg-[#f0eefc] font-semibold text-primary"
                : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}
