"use client";

import { useState } from "react";
import type { WorkflowRun } from "@workflow/shared";
import { Button, Card } from "../../components/ui";
import { PageHeading } from "../../components/page-heading";
import { apiRequest } from "../../lib/api";
import { useDashboard } from "../../lib/hooks";

export default function RunsPage() {
  const { dashboard, loading, error, refresh } = useDashboard();
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [expandedRuns, setExpandedRuns] = useState<Record<string, WorkflowRun>>({});
  const [detailLoading, setDetailLoading] = useState(false);

  const toggleRun = async (run: (typeof dashboard.recentRuns)[number]) => {
    if (expandedRunId === run.id) {
      setExpandedRunId(null);
      return;
    }
    setExpandedRunId(run.id);
    if (expandedRuns[run.id]) return;
    setDetailLoading(true);
    try {
      const runs = await apiRequest<WorkflowRun[]>(`/api/workflows/${run.workflowId}/runs`);
      const detail = runs.find((item) => item.id === run.id);
      if (detail) {
        setExpandedRuns((current) => ({ ...current, [run.id]: detail }));
      }
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <>
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <PageHeading
        title="실행 이력"
        description="전체 Workflow 실행 상태를 확인합니다."
        action={<Button onClick={() => void refresh()}>새로고침</Button>}
      />
      <Card>
        {loading ? (
          <div className="py-16 text-center text-sm text-muted">불러오는 중...</div>
        ) : dashboard.recentRuns.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted">실행 기록이 없습니다.</div>
        ) : dashboard.recentRuns.map((run) => {
          const detail = expandedRuns[run.id];
          return (
            <div key={run.id} className="border-b border-line last:border-0">
              <button
                type="button"
                onClick={() => void toggleRun(run)}
                className="flex w-full items-center justify-between px-5 py-4 text-left hover:bg-slate-50"
              >
                <div>
                  <strong className="text-sm">{run.workflowName ?? "Workflow"}</strong>
                  <span className="mt-1 block text-xs text-muted">{new Date(run.startedAt).toLocaleString("ko-KR")}</span>
                </div>
                <span className={`text-xs font-semibold ${run.status === "failed" ? "text-red-600" : "text-primary"}`}>
                  {run.status}
                </span>
              </button>
              {expandedRunId === run.id && (
                <div className="border-t border-line bg-slate-50 px-5 py-4">
                  {detailLoading && !detail ? (
                    <div className="py-4 text-center text-xs text-muted">단계 결과를 불러오는 중...</div>
                  ) : detail?.steps?.length ? (
                    <div className="grid gap-3">
                      {detail.steps.map((step) => (
                        <div key={step.id} className="rounded-lg border border-line bg-white p-4">
                          <div className="mb-3 flex items-center justify-between">
                            <strong className="text-sm">{step.sequence}. {step.agent}</strong>
                            <span className={`text-xs font-semibold ${step.status === "failed" ? "text-red-600" : "text-primary"}`}>
                              {step.status}
                            </span>
                          </div>
                          {step.errorSummary && (
                            <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                              {step.errorSummary}
                            </p>
                          )}
                          <div className="grid gap-3 md:grid-cols-2">
                            <div>
                              <h3 className="mb-1.5 text-xs font-bold text-slate-600">입력</h3>
                              <pre className="max-h-64 overflow-auto rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
                                {JSON.stringify(step.input, null, 2)}
                              </pre>
                            </div>
                            <div>
                              <h3 className="mb-1.5 text-xs font-bold text-slate-600">출력</h3>
                              <pre className="max-h-64 overflow-auto rounded-lg bg-slate-950 p-3 text-xs leading-5 text-slate-100">
                                {step.output ? JSON.stringify(step.output, null, 2) : "출력 없음"}
                              </pre>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="py-4 text-center text-xs text-muted">단계 결과가 없습니다.</div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </Card>
    </>
  );
}
