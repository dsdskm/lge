"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Workflow } from "@workflow/shared";
import { Button, Card } from "../../components/ui";
import { PageHeading } from "../../components/page-heading";
import { apiRequest } from "../../lib/api";
import { useCreationHeaders, useDashboard } from "../../lib/hooks";
import { WorkflowRunHistory } from "../../components/workflows/run-history";

export default function WorkflowsPage() {
  const router = useRouter();
  const creationHeaders = useCreationHeaders();
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const { dashboard, loading, error, refresh } = useDashboard();

  const createWorkflow = async () => {
    if (creating) return;
    setCreating(true);
    setCreateError("");
    const body = JSON.stringify({
      name: `새 Workflow ${dashboard.workflows.length + 1}`,
      description: "",
      definition: {
        stages: [{
          id: `stage-${crypto.randomUUID().slice(0, 8)}`,
          name: "첫 단계",
          nodes: [],
          knowledgeAgentIds: [],
        }],
      },
      visibility: "private",
    });
    try {
    const workflow = await apiRequest<Workflow>("/api/workflows", {
      method: "POST",
      headers: creationHeaders(body),
      body,
    });
    await refresh();
    router.push(`/workflows/${workflow.id}`);
    } catch (reason) {
      setCreateError(reason instanceof Error ? reason.message : "Workflow를 등록하지 못했습니다.");
    } finally { setCreating(false); }
  };

  const deleteWorkflow = async (workflow: Workflow) => {
    if (!window.confirm(`"${workflow.name}" Workflow를 삭제할까요?`)) return;
    await apiRequest(`/api/workflows/${workflow.id}`, { method: "DELETE" });
    await refresh();
  };

  return (
    <>
      {(error || createError) && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{createError || error}</div>}
      <PageHeading
        title="Workflows"
        description="단계와 노드를 자유롭게 조합해 Workflow를 구성합니다."
        action={<Button tone="primary" disabled={creating || loading} onClick={() => void createWorkflow()}>{creating ? "등록 중..." : "+ Workflow 만들기"}</Button>}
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
      <WorkflowRunHistory runs={dashboard.recentRuns} loading={loading} onRefresh={() => void refresh()} />
    </>
  );
}
