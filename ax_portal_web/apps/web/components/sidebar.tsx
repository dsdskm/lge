"use client";

import Link from "next/link";

const navigation = [
  { id: "overview", href: "/", label: "대시보드" },
  { id: "contents", href: "/contents", label: "Contents" },
  { id: "workflows", href: "/workflows", label: "Workflows" },
  { id: "agents", href: "/agents", label: "Agents" },
  { id: "skills", href: "/skills", label: "Skills" },
  { id: "tools", href: "/tools", label: "Tools" },
  { id: "llm", href: "/llm", label: "LLM" },
  { id: "runs", href: "/runs", label: "실행 이력" },
] as const;

export type Section = (typeof navigation)[number]["id"];

export function Sidebar({
  section,
}: {
  section: Section;
}) {
  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-line bg-white px-4 py-5">
      <div className="flex items-center gap-2 px-2 pb-7">
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-sm font-bold text-white">
          RL
        </div>
        <div>
          <strong className="block text-sm">Robotics Lab</strong>
          <strong className="block text-sm">AX Portal</strong>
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
