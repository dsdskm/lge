"use client";

import { useState } from "react";
import type { WorkflowRun } from "@workflow/shared";
import { Button, Card } from "../ui";
import { apiRequest } from "../../lib/api";

export function WorkflowRunHistory({
  runs,
  loading,
  onRefresh,
}: {
  runs: WorkflowRun[];
  loading: boolean;
  onRefresh: () => void;
}) {
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [expandedRuns, setExpandedRuns] = useState<Record<string, WorkflowRun>>({});
  const [detailLoadingId, setDetailLoadingId] = useState<string | null>(null);
  const [detailErrors, setDetailErrors] = useState<Record<string, string>>({});

  const toggleRun = async (run: WorkflowRun) => {
    if (expandedRunId === run.id) {
      setExpandedRunId(null);
      return;
    }
    setExpandedRunId(run.id);
    if (expandedRuns[run.id]) return;
    setDetailLoadingId(run.id);
    setDetailErrors((current) => ({ ...current, [run.id]: "" }));
    try {
      const runs = await apiRequest<WorkflowRun[]>(`/api/workflows/${run.workflowId}/runs`);
      const detail = runs.find((item) => item.id === run.id);
      if (!detail) throw new Error("실행 기록을 찾을 수 없습니다. 목록을 새로고침하세요.");
      setExpandedRuns((current) => ({ ...current, [run.id]: detail }));
    } catch (reason) {
      setDetailErrors((current) => ({
        ...current,
        [run.id]: reason instanceof Error ? reason.message : "실행 상세를 불러오지 못했습니다.",
      }));
    } finally {
      setDetailLoadingId((current) => current === run.id ? null : current);
    }
  };

  return (
    <section className="mt-6" aria-labelledby="workflow-history-heading">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="font-bold" id="workflow-history-heading">최근 실행 이력</h2>
          <p className="mt-1 text-xs text-muted">전체 기록은 각 Workflow 상세 화면에서 확인할 수 있습니다.</p>
        </div>
        <Button disabled={loading} onClick={onRefresh}>실행 이력 새로고침</Button>
      </div>
      <Card>
        {loading ? (
          <div className="py-16 text-center text-sm text-muted">불러오는 중...</div>
        ) : runs.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted">실행 기록이 없습니다.</div>
        ) : runs.map((run) => {
          const detail = expandedRuns[run.id];
          return (
            <div key={run.id} className="border-b border-line last:border-0">
              <button
                type="button"
                aria-expanded={expandedRunId === run.id}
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
                  {detailErrors[run.id] ? (
                    <p className="text-xs text-red-700" role="alert">{detailErrors[run.id]}</p>
                  ) : detailLoadingId === run.id && !detail ? (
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
    </section>
  );
}
