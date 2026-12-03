"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { emptyWorkflowDefinition } from "@workflow/shared";
import type { Workflow } from "@workflow/shared";
import { Button, Card } from "../../components/ui";
import { PageHeading } from "../../components/page-heading";
import { apiRequest } from "../../lib/api";
import { useDashboard } from "../../lib/hooks";

export default function WorkflowsPage() {
  const router = useRouter();
  const { dashboard, loading, error, refresh } = useDashboard();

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

  const deleteWorkflow = async (workflow: Workflow) => {
    if (!window.confirm(`"${workflow.name}" Workflow를 삭제할까요?`)) return;
    await apiRequest(`/api/workflows/${workflow.id}`, { method: "DELETE" });
    await refresh();
  };

  return (
    <>
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <PageHeading
        title="Workflows"
        description="단계와 노드를 자유롭게 조합해 Workflow를 구성합니다."
        action={<Button tone="primary" onClick={() => void createWorkflow()}>+ Workflow 만들기</Button>}
      />
      <Card>
        {loading ? (
          <div className="py-16 text-center text-sm text-muted">불러오는 중...</div>
        ) : dashboard.workflows.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted">첫 Workflow를 만들어보세요.</div>
        ) : dashboard.workflows.map((workflow) => (
          <div key={workflow.id} className="flex items-center gap-3 border-b border-line px-5 py-4 last:border-0">
            <Link href={`/workflows/${workflow.id}`} className="flex-1 text-left">
              <strong className="block text-sm">{workflow.name}</strong>
              <span className="mt-1 block text-xs text-muted">
                {workflow.visibility === "public" ? "공개" : "비공개"} ·{" "}
                작성자 {workflow.createdById ?? "시스템"} ·{" "}
                {workflow.definition.stages.length}개 단계 · v{workflow.version} · {workflow.status}
              </span>
            </Link>
            <Button tone="danger" onClick={() => void deleteWorkflow(workflow)}>삭제</Button>
          </div>
        ))}
      </Card>
    </>
  );
}
