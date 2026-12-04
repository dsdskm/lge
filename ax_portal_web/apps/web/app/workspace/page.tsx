"use client";

import Link from "next/link";
import { Button, Card } from "../../components/ui";
import { PageHeading } from "../../components/page-heading";
import { useWorkspace } from "../../lib/hooks";

const sections = [
  { id: "workflows", label: "Workflows", singular: "Workflow" },
  { id: "agents", label: "Agents", singular: "Agent" },
  { id: "skills", label: "Skills", singular: "Skill" },
  { id: "tools", label: "Tools", singular: "Tool" },
] as const;

export default function WorkspacePage() {
  const { workspace, loading, error, refresh } = useWorkspace();

  return (
    <>
      <PageHeading
        title="내 Workspace"
        description="내가 직접 만든 Workflow, Agent, Skill, Tool을 한곳에서 확인합니다."
        action={<Button disabled={loading} onClick={() => void refresh()}>새로고침</Button>}
      />
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}
      {loading ? (
        <div className="py-16 text-center text-sm text-muted">Workspace를 불러오는 중...</div>
      ) : workspace && (
        <>
          <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {sections.map((section) => (
              <a key={section.id} href={`#${section.id}`}>
                <Card className="p-5 hover:border-primary">
                  <span className="text-xs font-semibold text-muted">{section.label}</span>
                  <strong className="mt-3 block text-3xl text-ink">
                    {workspace[section.id].length}
                  </strong>
                </Card>
              </a>
            ))}
          </div>
          <div className="grid gap-5">
            {sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-6">
                <Card>
                  <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
                    <h2 className="font-bold">{section.label} · {workspace[section.id].length}</h2>
                    <Link href={`/${section.id}`} className="text-xs font-semibold text-primary">
                      전체 목록
                    </Link>
                  </div>
                  {workspace[section.id].length === 0 ? (
                    <div className="px-5 py-12 text-center text-sm text-muted">
                      직접 만든 {section.singular}가 없습니다.
                    </div>
                  ) : workspace[section.id].map((item) => (
                    <Link
                      key={item.id}
                      href={section.id === "workflows"
                        ? `/workflows/${encodeURIComponent(item.id)}`
                        : `/${section.id}#${encodeURIComponent(item.id)}`}
                      className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 last:border-0 hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <strong className="block text-sm">{item.name}</strong>
                        <p className="mt-1 truncate text-xs text-muted">
                          {item.description || "설명이 없습니다."}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs text-muted">
                        {item.visibility === "private" ? "비공개" : "공개"}
                      </span>
                    </Link>
                  ))}
                </Card>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
