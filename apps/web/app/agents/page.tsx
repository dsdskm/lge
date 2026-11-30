"use client";

import { useEffect, useState } from "react";
import type { AgentAvailability } from "@workflow/shared";
import { Button, Card, Field } from "../../components/ui";
import { PageHeading } from "../../components/page-heading";
import { apiRequest } from "../../lib/api";
import { useAgents } from "../../lib/hooks";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary";
const textareaClass =
  "min-h-24 w-full resize-y rounded-lg border border-line bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-primary";

export default function AgentsPage() {
  const { agents, loading, error, refresh } = useAgents();
  const [name, setName] = useState("");
  const [baseUrl, setBaseUrl] = useState("http://127.0.0.1:4326");
  const [executionPath, setExecutionPath] = useState("/run");
  const [stageId, setStageId] = useState("planning");
  const [guidance, setGuidance] = useState("");
  const [commonGuidance, setCommonGuidance] = useState("");
  const [savingGuidance, setSavingGuidance] = useState(false);

  useEffect(() => {
    void apiRequest<{ guidance: string }>("/api/agent-guidance")
      .then(({ guidance }) => setCommonGuidance(guidance))
      .catch(() => undefined);
  }, []);

  const saveCommonGuidance = async () => {
    setSavingGuidance(true);
    try {
      await apiRequest<{ guidance: string }>("/api/agent-guidance", {
        method: "PUT",
        body: JSON.stringify({ guidance: commonGuidance }),
      });
    } finally {
      setSavingGuidance(false);
    }
  };

  const createAgent = async () => {
    await apiRequest("/api/agents", {
      method: "POST",
      body: JSON.stringify({ name, description: "", stageId, baseUrl, executionPath, guidance }),
    });
    setName("");
    setGuidance("");
    await refresh();
  };

  const deleteAgent = async (agent: AgentAvailability) => {
    if (!window.confirm(`"${agent.name}" Agent를 삭제할까요?`)) return;
    await apiRequest(`/api/agents/${agent.id}`, { method: "DELETE" });
    await refresh();
  };

  return (
    <>
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <PageHeading
        title="Agents"
        description="외부 REST Agent를 등록하고 Workflow Stage에 배치합니다."
        action={<Button onClick={() => void refresh()}>새로고침</Button>}
      />
      <div className="grid gap-5">
        <Card className="p-5">
          <h2 className="mb-4 font-bold">Agent 등록</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Field label="Stage ID"><input className={inputClass} value={stageId} onChange={(event) => setStageId(event.target.value)} /></Field>
            <Field label="이름"><input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} /></Field>
            <Field label="서비스 주소"><input className={inputClass} value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} /></Field>
            <Field label="실행 경로"><input className={inputClass} value={executionPath} onChange={(event) => setExecutionPath(event.target.value)} /></Field>
          </div>
          <label className="mt-3 grid gap-1 text-sm">
            <span className="font-semibold">Agent별 지침 (선택)</span>
            <textarea
              className={textareaClass}
              maxLength={4000}
              value={guidance}
              placeholder="이 Agent에만 적용할 지침을 입력하세요."
              onChange={(event) => setGuidance(event.target.value)}
            />
          </label>
          <Button tone="primary" className="mt-3" disabled={!name.trim()} onClick={() => void createAgent()}>Agent 등록</Button>
        </Card>

        <Card className="p-5">
          <h2 className="font-bold">모든 Agent 공통 지침</h2>
          <p className="mt-1 text-xs leading-5 text-muted">
            모든 Workflow의 Agent 실행에 기본 적용되며, Agent별 지침과 단계별 커스텀 지침, 지식 Agent 지침과 함께 전달됩니다.
          </p>
          <textarea
            className={`mt-3 ${textareaClass}`}
            maxLength={4000}
            value={commonGuidance}
            placeholder="예: 근거가 불명확한 수치는 추정치로 표시하고, 미확인 항목은 명시하세요."
            onChange={(event) => setCommonGuidance(event.target.value)}
          />
          <Button
            tone="primary"
            className="mt-3"
            disabled={savingGuidance}
            onClick={() => void saveCommonGuidance()}
          >
            {savingGuidance ? "저장 중..." : "공통 지침 저장"}
          </Button>
        </Card>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {loading ? (
            <Card className="col-span-full py-12 text-center text-sm text-muted">불러오는 중...</Card>
          ) : agents.map((agent) => (
            <AgentCard key={agent.id} agent={agent} onChanged={refresh} onDelete={() => void deleteAgent(agent)} />
          ))}
        </div>
      </div>
    </>
  );
}

function AgentCard({
  agent,
  onChanged,
  onDelete,
}: {
  agent: AgentAvailability;
  onChanged: () => Promise<void>;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState(agent.guidance ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(agent.guidance ?? "");
  }, [agent.guidance]);

  const saveGuidance = async () => {
    setSaving(true);
    try {
      await apiRequest(`/api/agents/${agent.id}`, {
        method: "PATCH",
        body: JSON.stringify({ guidance: draft }),
      });
      await onChanged();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <span className="rounded-md bg-[#f0eefc] px-2 py-1 text-[10px] font-bold text-primary">{agent.stageId}</span>
        <span className={`text-xs ${agent.status === "available" ? "text-emerald-600" : "text-red-600"}`}>
          {agent.status === "available" ? "사용 가능" : "연결 안 됨"}
        </span>
      </div>
      <h2 className="mt-4 text-sm font-bold">{agent.name}</h2>
      <p className="mt-1 min-h-10 text-xs leading-5 text-muted">{agent.description || "설명이 없습니다."}</p>
      <code className="mt-3 block truncate text-[10px] text-slate-500">{agent.baseUrl}{agent.executionPath}</code>
      <label className="mt-3 grid gap-1 text-xs">
        <span className="font-semibold text-slate-600">Agent별 지침</span>
        <textarea
          className="min-h-20 w-full resize-y rounded-lg border border-line bg-white px-3 py-2 text-xs leading-5 outline-none focus:border-primary"
          maxLength={4000}
          value={draft}
          placeholder="이 Agent에만 적용할 지침"
          onChange={(event) => setDraft(event.target.value)}
        />
      </label>
      <div className="mt-3 flex gap-2">
        <Button tone="primary" disabled={saving || draft === (agent.guidance ?? "")} onClick={() => void saveGuidance()}>
          {saving ? "저장 중..." : "지침 저장"}
        </Button>
        <Button tone="danger" onClick={onDelete}>삭제</Button>
      </div>
    </Card>
  );
}
