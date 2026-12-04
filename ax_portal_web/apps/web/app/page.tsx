"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { emptyWorkflowDefinition } from "@workflow/shared";
import type { Workflow } from "@workflow/shared";
import { Button, Card } from "../components/ui";
import { PageHeading } from "../components/page-heading";
import { apiRequest } from "../lib/api";
import { useAgents, useDashboard } from "../lib/hooks";

export default function OverviewPage() {
  const router = useRouter();
  const { dashboard, loading, error, refresh } = useDashboard();
  const { agents } = useAgents();

  const createWorkflow = async () => {
    const workflow = await apiRequest<Workflow>("/api/workflows", {
      method: "POST",
      body: JSON.stringify({
        name: `새 Workflow ${dashboard.workflows.length + 1}`,
        description: "",
        definition: emptyWorkflowDefinition,
        visibility: "private",
      }),
    });
    await refresh();
    router.push(`/workflows/${workflow.id}`);
  };

  if (loading) {
    return <div className="py-16 text-center text-sm text-muted">대시보드를 불러오는 중...</div>;
  }

  return (
    <>
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <PageHeading
        title="Dashboard"
        description="Workflow 구성과 실행 현황을 한곳에서 확인합니다."
        action={<Button tone="primary" onClick={() => void createWorkflow()}>+ Workflow 만들기</Button>}
      />
      <div className="grid grid-cols-4 gap-4">
        {[
          ["Workflows", dashboard.counts.workflows],
          ["활성 Workflow", dashboard.counts.activeWorkflows],
          ["최근 실행", dashboard.counts.recentRuns],
          ["사용 가능 Agent", agents.filter((agent) => agent.status === "available").length],
        ].map(([label, value]) => (
          <Card key={String(label)} className="p-5">
            <span className="text-xs font-semibold text-muted">{label}</span>
            <strong className="mt-3 block text-3xl text-ink">{String(value).padStart(2, "0")}</strong>
          </Card>
        ))}
      </div>
      <Card className="mt-5">
        <div className="border-b border-line px-5 py-4">
          <h2 className="font-bold">Workflows</h2>
        </div>
        {dashboard.workflows.length === 0 ? (
          <div className="py-14 text-center text-sm text-muted">아직 Workflow가 없습니다.</div>
        ) : dashboard.workflows.map((workflow) => (
          <Link
            key={workflow.id}
            href={`/workflows/${workflow.id}`}
            className="flex w-full items-center justify-between border-b border-line px-5 py-4 text-left last:border-0 hover:bg-slate-50"
          >
            <div>
              <strong className="text-sm">{workflow.name}</strong>
              <p className="mt-1 text-xs text-muted">
                {workflow.definition.stages.length}개 단계 · v{workflow.version}
              </p>
            </div>
            <span className="text-xs text-muted">{workflow.status}</span>
          </Link>
        ))}
      </Card>
    </>
  );
}
