"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import type {
  PrototypeRunInput,
  WorkflowDefinition,
  WorkflowNode,
  WorkflowRun,
  WorkflowStage,
} from "@workflow/shared";
import { Button, Card } from "../../../components/ui";
import { PageHeading } from "../../../components/page-heading";
import { NodeEditor } from "../../../components/workflows/node-editor";
import { apiRequest } from "../../../lib/api";
import { useAgents, useSkills, useWorkflow } from "../../../lib/hooks";

function moveStage(stages: WorkflowStage[], fromId: string, toId: string): WorkflowStage[] {
  const from = stages.findIndex((stage) => stage.id === fromId);
  const to = stages.findIndex((stage) => stage.id === toId);
  if (from < 0 || to < 0 || from === to) return stages;
  const next = [...stages];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}

export default function WorkflowDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const { workflow, runs, loading, error, refresh, setWorkflow } = useWorkflow(id);
  const { agents } = useAgents();
  const { skills } = useSkills();
  const [draft, setDraft] = useState<WorkflowDefinition | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const [dragStageId, setDragStageId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [visibility, setVisibility] = useState<"public" | "private">("private");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (workflow) {
      const nextDraft = structuredClone(workflow.definition);
      setDraft(nextDraft);
      setName(workflow.name);
      setDescription(workflow.description);
      setVisibility(workflow.visibility ?? "public");
      setSelectedStageId((current) =>
        current && nextDraft.stages.some((stage) => stage.id === current)
          ? current
          : nextDraft.stages[0]?.id ?? null,
      );
    }
  }, [workflow]);

  useEffect(() => {
    if (!selectedRunId && runs.length > 0) {
      setSelectedRunId(runs[0].id);
    }
  }, [runs, selectedRunId]);

  if (loading) return <div className="py-16 text-center text-sm text-muted">Workflow를 불러오는 중...</div>;
  if (!workflow || !draft) return <div className="py-16 text-center text-sm text-muted">Workflow를 찾을 수 없습니다.</div>;
  const selectedStage = draft.stages.find((stage) => stage.id === selectedStageId) ?? null;

  const updateNodes = (
    stageId: string,
    updater: (nodes: WorkflowNode[]) => WorkflowNode[],
  ) => {
    setDraft((current) => current ? {
      stages: current.stages.map((stage) =>
        stage.id === stageId ? { ...stage, nodes: updater(stage.nodes) } : stage,
      ),
    } : current);
  };

  const save = async () => {
    setSaving(true);
    try {
      const updated = await apiRequest<typeof workflow>(
        `/api/workflows/${workflow.id}/definition`,
        {
          method: "PATCH",
          body: JSON.stringify({
            definition: draft,
            visibility,
            name,
            description,
          }),
        },
      );
      setWorkflow(updated);
      await refresh();
    } finally {
      setSaving(false);
    }
  };

  const run = async () => {
    setRunning(true);
    try {
      const runResult = await apiRequest<WorkflowRun>(
        `/api/workflows/${workflow.id}/runs`,
        {
          method: "POST",
          body: JSON.stringify({
            requirements: {
              robotName: "Mobile Rover",
              designBrief: "Indoor delivery robot",
              dimensions: {
                baseLength: 0.42,
                baseWidth: 0.32,
                bodyHeight: 0.14,
                wheelRadius: 0.075,
                wheelWidth: 0.035,
                wheelTrack: 0.28,
                chassisMass: 8,
              },
            },
            scenario: {
              durationSec: 8,
              linearVelocity: 0.25,
              angularVelocity: 0.1,
              timeStep: 0.1,
              obstacles: [],
            },
          } satisfies PrototypeRunInput),
        },
      );
      setSelectedRunId(runResult.id);
      await refresh();
    } finally {
      setRunning(false);
    }
  };

  const deleteWorkflow = async () => {
    if (!window.confirm(`"${workflow.name}" Workflow를 삭제할까요?`)) return;
    await apiRequest(`/api/workflows/${workflow.id}`, { method: "DELETE" });
    router.push("/workflows");
  };

  return (
    <>
      <Link href="/workflows" className="mb-4 block text-sm text-muted hover:text-ink">← Workflow 목록</Link>
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <PageHeading
        title={workflow.name}
        description={workflow.description || "사용자 정의 단계와 노드로 구성된 Workflow"}
        action={
          <div className="flex gap-2">
            <select
              className="h-9 rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary"
              value={visibility}
              onChange={(event) =>
                setVisibility(event.target.value as "public" | "private")
              }
            >
              <option value="private">비공개</option>
              <option value="public">공개</option>
            </select>
            <Button onClick={() => void save()} disabled={saving}>{saving ? "저장 중..." : "구성 저장"}</Button>
            <Button tone="primary" onClick={() => void run()} disabled={running || draft.stages.length === 0}>
              {running ? "실행 중..." : "Workflow 실행"}
            </Button>
            <Button tone="danger" onClick={() => void deleteWorkflow()}>삭제</Button>
          </div>
        }
      />
      <Card className="mb-5 p-5">
        <h2 className="mb-3 font-bold">Workflow 정보</h2>
        <div className="grid gap-3 md:grid-cols-[1fr_1.5fr]">
          <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
            <span>이름</span>
            <input
              className="h-9 rounded-lg border border-line bg-white px-3 text-sm font-normal outline-none focus:border-primary"
              maxLength={100}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
            <span>설명</span>
            <input
              className="h-9 rounded-lg border border-line bg-white px-3 text-sm font-normal outline-none focus:border-primary"
              maxLength={500}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
        </div>
      </Card>
      <div className="grid gap-5">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <h2 className="font-bold">Workflow 구성</h2>
              <p className="mt-1 text-xs text-muted">단계를 좌에서 우로 확인하고, 드래그해 순서를 바꾸거나 카드를 선택해 편집합니다.</p>
            </div>
            <Button onClick={() => {
              const stageId = `stage-${crypto.randomUUID().slice(0, 8)}`;
              setDraft((current) => current ? {
                stages: [
                  ...current.stages,
                  { id: stageId, name: "새 단계", nodes: [], knowledgeAgentIds: [] },
                ],
              } : current);
              setSelectedStageId(stageId);
            }}>
              + 단계 추가
            </Button>
          </div>
          <div className="overflow-x-auto p-5">
            {draft.stages.length === 0 && (
              <div className="rounded-lg border border-dashed border-slate-300 py-12 text-center text-sm text-muted">
                단계 추가 버튼으로 첫 단계를 구성하세요.
              </div>
            )}
            <div className="flex min-w-max items-center gap-3">
              {draft.stages.map((stage, stageIndex) => (
                <div
                  key={stage.id}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", stage.id);
                    setDragStageId(stage.id);
                  }}
                  onDragOver={(event) => {
                    if (!dragStageId) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = "move";
                    if (dragStageId !== stage.id) {
                      setDraft((current) => current
                        ? { stages: moveStage(current.stages, dragStageId, stage.id) }
                        : current);
                    }
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    setDragStageId(null);
                  }}
                  onDragEnd={() => setDragStageId(null)}
                  className="flex items-center gap-3"
                >
                  {stageIndex > 0 && <span className="text-lg text-slate-300">→</span>}
                  <button
                    type="button"
                    onClick={() => setSelectedStageId(stage.id)}
                    className={`w-44 cursor-grab rounded-xl border p-3 text-left transition active:cursor-grabbing ${
                      selectedStageId === stage.id
                        ? "border-primary bg-[#f7f6fd] shadow-sm"
                        : "border-line bg-white hover:border-slate-300"
                    } ${dragStageId === stage.id ? "opacity-50" : ""}`}
                  >
                    <div className="mb-2 flex items-center gap-2">
                      <span className="grid h-6 w-6 place-items-center rounded-md bg-[#f0eefc] text-[10px] font-bold text-primary">
                        {stageIndex + 1}
                      </span>
                      <strong className="truncate text-sm">{stage.name ?? stage.id}</strong>
                    </div>
                    <div className="flex gap-1">
                      {stage.nodes.map((node) => (
                        <span
                          key={node.id}
                          className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                            node.kind === "agent" ? "bg-[#f0eefc] text-primary" : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {node.kind}
                        </span>
                      ))}
                      {stage.nodes.length === 0 && <span className="text-[10px] text-muted">구성 없음</span>}
                    </div>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </Card>
        {selectedStage && (
          <Card className="p-5">
            <div className="mb-4 flex items-center gap-3 border-b border-line pb-4">
              <span className="text-xs font-bold text-primary">
                {String(draft.stages.findIndex((stage) => stage.id === selectedStage.id) + 1).padStart(2, "0")}
              </span>
              <input
                aria-label="Stage 이름"
                className="h-9 max-w-sm rounded-lg border border-line bg-white px-3 text-sm"
                value={selectedStage.name ?? selectedStage.id}
                onChange={(event) => setDraft((current) => current ? {
                  stages: current.stages.map((stage) =>
                    stage.id === selectedStage.id
                      ? { ...stage, name: event.target.value }
                      : stage,
                  ),
                } : current)}
              />
              <Button
                tone="danger"
                className="ml-auto"
                onClick={() => {
                  setDraft((current) => {
                    if (!current) return current;
                    const remaining = current.stages.filter((stage) => stage.id !== selectedStage.id);
                    setSelectedStageId(remaining[0]?.id ?? null);
                    return { stages: remaining };
                  });
                }}
              >
                단계 삭제
              </Button>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-2">
              {selectedStage.nodes.map((node, nodeIndex) => (
                <div key={node.id} className="flex items-center gap-2">
                  {nodeIndex > 0 && <span className="text-slate-300">→</span>}
                  <NodeEditor
                    node={node}
                    agents={agents}
                    skills={skills}
                    onChange={(next) => updateNodes(selectedStage.id, (nodes) =>
                      nodes.map((item) => item.id === node.id ? next : item),
                    )}
                    onDelete={() => updateNodes(selectedStage.id, (nodes) =>
                      nodes.filter((item) => item.id !== node.id),
                    )}
                  />
                </div>
              ))}
              {selectedStage.nodes.length === 0 && (
                <span className="text-sm text-muted">Agent 또는 Skill을 추가하세요.</span>
              )}
            </div>
            <div className="mt-3 flex gap-2">
              <Button
                onClick={() => {
                  const agent = agents.find((item) => item.stageId === selectedStage.id) ?? agents[0];
                  if (!agent) return;
                  updateNodes(selectedStage.id, (nodes) => [
                    ...nodes,
                    { id: crypto.randomUUID(), kind: "agent", agent: agent.id },
                  ]);
                }}
                disabled={agents.length === 0}
              >
                + Agent
              </Button>
              {skills[0] && (
                <Button onClick={() => updateNodes(selectedStage.id, (nodes) => [
                  ...nodes,
                  { id: crypto.randomUUID(), kind: "skill", skill: skills[0].id },
                ])}>
                  + Skill
                </Button>
              )}
            </div>
          </Card>
        )}
        <Card className="h-fit">
          <div className="border-b border-line px-5 py-4"><h2 className="font-bold">실행 이력</h2></div>
          {runs.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted">실행 기록이 없습니다.</div>
          ) : runs.map((run) => (
            <button
              type="button"
              key={run.id}
              onClick={() => setSelectedRunId(run.id)}
              className={`w-full border-b border-line px-5 py-4 text-left last:border-0 ${
                selectedRunId === run.id ? "bg-[#f7f6fd]" : "hover:bg-slate-50"
              }`}
            >
              <strong className="block text-sm">{run.status}</strong>
              <span className="mt-1 block text-xs text-muted">
                {new Date(run.startedAt).toLocaleString("ko-KR")}
              </span>
            </button>
          ))}
        </Card>
        {selectedRunId && (() => {
          const selectedRun = runs.find((run) => run.id === selectedRunId);
          if (!selectedRun) return null;
          return (
            <Card>
              <div className="border-b border-line px-5 py-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-bold">단계별 실행 결과</h2>
                  <span className={`text-xs font-bold ${selectedRun.status === "failed" ? "text-red-600" : "text-primary"}`}>
                    {selectedRun.status}
                  </span>
                </div>
                {selectedRun.errorSummary && (
                  <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {selectedRun.errorSummary}
                  </p>
                )}
              </div>
              {selectedRun.steps?.length ? (
                <div className="divide-y divide-line">
                  {selectedRun.steps.map((step) => (
                    <div key={step.id} className="px-5 py-4">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <div>
                          <span className="mr-2 text-xs font-bold text-primary">{String(step.sequence).padStart(2, "0")}</span>
                          <strong className="text-sm">{step.agent}</strong>
                        </div>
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
                <div className="py-12 text-center text-sm text-muted">단계 결과가 없습니다.</div>
              )}
            </Card>
          );
        })()}
      </div>
    </>
  );
}
