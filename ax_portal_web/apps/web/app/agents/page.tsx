"use client";

import { useEffect, useState } from "react";
import type {
  AgentAttachment,
  AgentAvailability,
  Skill,
} from "@workflow/shared";
import { Button, Card, Field } from "../../components/ui";
import { PageHeading } from "../../components/page-heading";
import { apiRequest } from "../../lib/api";
import { useAgents, useSkills } from "../../lib/hooks";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary";
const textareaClass =
  "min-h-28 w-full resize-y rounded-lg border border-line bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-primary";

type AgentKind = "rest" | "prompt" | "copilot-link";
type LlmStatus = {
  defaultModel: string;
  models: Array<{ id: string; label: string; provider: string }>;
  providers: {
    azure: { configured: boolean };
    claudeCli: { available: boolean; authenticated: boolean; message: string };
  };
};

async function fileToAttachment(file: File): Promise<AgentAttachment> {
  const buffer = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < buffer.length; offset += 0x8000) {
    binary += String.fromCharCode(...buffer.subarray(offset, offset + 0x8000));
  }
  return {
    name: file.name,
    mimeType: file.type || "application/octet-stream",
    size: file.size,
    content: btoa(binary),
  };
}

export default function AgentsPage() {
  const { agents, loading, error, refresh } = useAgents();
  const { skills } = useSkills();
  const [status, setStatus] = useState<LlmStatus | null>(null);
  const [kind, setKind] = useState<AgentKind>("rest");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [baseUrl, setBaseUrl] = useState("http://127.0.0.1:4326");
  const [executionPath, setExecutionPath] = useState("/run");
  const [stageId, setStageId] = useState("planning");
  const [linkUrl, setLinkUrl] = useState("");
  const [model, setModel] = useState("");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<AgentAttachment[]>([]);
  const [visibility, setVisibility] = useState<"public" | "private">("private");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    void apiRequest<LlmStatus>("/api/llm/status")
      .then((value) => {
        setStatus(value);
        setModel((current) => current || value.defaultModel);
      })
      .catch(() => undefined);
  }, []);

  const createAgent = async () => {
    setSaveError("");
    setSaving(true);
    try {
      await apiRequest("/api/agents", {
        method: "POST",
        body: JSON.stringify({
          kind,
          name,
          description,
          stageId,
          visibility,
          ...(kind === "rest"
            ? { baseUrl, executionPath }
            : kind === "prompt"
              ? { model, systemPrompt, skillIds: selectedSkills, attachments }
              : { linkUrl }),
        }),
      });
      setName("");
      setDescription("");
      setSystemPrompt("");
      setSelectedSkills([]);
      setAttachments([]);
      setLinkUrl("");
      await refresh();
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : "Agent를 등록하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  };

  const deleteAgent = async (agent: AgentAvailability) => {
    if (!window.confirm(`"${agent.name}" Agent를 삭제할까요?`)) return;
    await apiRequest(`/api/agents/${agent.id}`, { method: "DELETE" });
    await refresh();
  };

  const valid =
    !!name.trim() &&
    (kind === "rest"
      ? !!baseUrl.trim() && !!executionPath.trim()
      : kind === "prompt"
        ? !!systemPrompt.trim() && !!model
        : !!linkUrl.trim());

  return (
    <>
      {(error || saveError) && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {saveError || error}
        </div>
      )}
      <PageHeading
        title="Agents"
        description="외부 REST, 포털 내 Prompt, Copilot Studio 링크형 Agent를 등록합니다."
        action={<Button onClick={() => void refresh()}>새로고침</Button>}
      />

      <Card className="mb-5 p-5">
        <h2 className="mb-4 font-bold">Agent 만들기</h2>
        <div className="mb-4 grid gap-3 md:grid-cols-3">
          {([
            ["rest", "외부 REST", "서비스 URL과 실행 경로를 호출합니다."],
            ["prompt", "포털 내 Prompt", "프롬프트, 모델, Skill, 첨부 파일로 구성합니다."],
            ["copilot-link", "Copilot Studio", "공유 링크만 연결해 Copilot에서 엽니다."],
          ] as const).map(([value, label, help]) => (
            <button
              className={`rounded-xl border p-4 text-left ${
                kind === value
                  ? "border-primary bg-[#f0eefc]"
                  : "border-line hover:bg-slate-50"
              }`}
              key={value}
              onClick={() => setKind(value)}
              type="button"
            >
              <strong className="block text-sm">{label}</strong>
              <span className="mt-1 block text-xs leading-5 text-muted">{help}</span>
            </button>
          ))}
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <Field label="이름">
            <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Stage ID">
            <input className={inputClass} value={stageId} onChange={(event) => setStageId(event.target.value)} />
          </Field>
          <Field label="공개 범위">
            <select className={inputClass} value={visibility} onChange={(event) => setVisibility(event.target.value as "public" | "private")}>
              <option value="private">비공개 (나만)</option>
              <option value="public">공개 (모든 사용자)</option>
            </select>
          </Field>
        </div>
        <label className="mt-3 grid gap-1 text-sm">
          <span className="font-semibold">설명</span>
          <textarea
            className={`${textareaClass} min-h-20`}
            maxLength={500}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>

        {kind === "rest" && (
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <Field label="서비스 주소">
              <input className={inputClass} type="url" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} />
            </Field>
            <Field label="실행 경로">
              <input className={inputClass} value={executionPath} onChange={(event) => setExecutionPath(event.target.value)} />
            </Field>
          </div>
        )}

        {kind === "prompt" && (
          <div className="mt-3 grid gap-4">
            <Field label="모델 (LLM 탭과 동일)">
              <select className={inputClass} value={model} onChange={(event) => setModel(event.target.value)}>
                {(status?.models ?? []).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </Field>
            <Field label="Agent 지침 / System Prompt">
              <textarea
                className={textareaClass}
                maxLength={16000}
                value={systemPrompt}
                placeholder="Agent의 역할, 처리 절차, 출력 형식과 제한 사항을 입력하세요."
                onChange={(event) => setSystemPrompt(event.target.value)}
              />
            </Field>
            <div>
              <div className="mb-2 text-xs font-semibold text-slate-600">연결할 Skill</div>
              <div className="grid gap-2 md:grid-cols-2">
                {skills.map((skill) => (
                  <label key={skill.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedSkills.includes(skill.id)}
                      onChange={(event) =>
                        setSelectedSkills((current) =>
                          event.target.checked
                            ? [...current, skill.id]
                            : current.filter((id) => id !== skill.id),
                        )
                      }
                    />
                    <span>{skill.name}</span>
                  </label>
                ))}
                {skills.length === 0 && <span className="text-xs text-muted">등록된 Skill이 없습니다.</span>}
              </div>
            </div>
            <Field label="참조 데이터 첨부 (텍스트/JSON/CSV/Markdown)">
              <input
                className="text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[#f0eefc] file:px-3 file:py-2 file:font-semibold file:text-primary"
                multiple
                type="file"
                accept=".txt,.md,.json,.csv"
                onChange={async (event) => {
                  const files = Array.from(event.target.files ?? []).slice(0, 10);
                  setAttachments(await Promise.all(files.map(fileToAttachment)));
                }}
              />
              {attachments.length > 0 && (
                <span className="text-[11px] text-muted">{attachments.map((item) => item.name).join(", ")}</span>
              )}
            </Field>
          </div>
        )}

        {kind === "copilot-link" && (
          <Field label="Copilot Studio 공유 링크">
            <input className={`${inputClass} mt-3`} type="url" value={linkUrl} placeholder="https://..." onChange={(event) => setLinkUrl(event.target.value)} />
          </Field>
        )}

        <div className="mt-5 flex items-center gap-3">
          <Button tone="primary" disabled={saving || !valid} onClick={() => void createAgent()}>
            {saving ? "등록 중..." : "Agent 등록"}
          </Button>
          {kind === "prompt" && status?.providers.claudeCli && !status.providers.claudeCli.authenticated && model.startsWith("claude-cli") && (
            <span className="text-xs text-amber-700">
              Claude 서버 인증 필요: API 컨테이너에서 <code>claude auth login</code>
            </span>
          )}
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {loading ? (
          <Card className="col-span-full py-12 text-center text-sm text-muted">불러오는 중...</Card>
        ) : agents.map((agent) => (
          <AgentCard key={agent.id} agent={agent} onDelete={() => void deleteAgent(agent)} />
        ))}
      </div>
    </>
  );
}

function AgentCard({ agent, onDelete }: { agent: AgentAvailability; onDelete: () => void }) {
  const [prompt, setPrompt] = useState("");
  const [answer, setAnswer] = useState("");
  const [running, setRunning] = useState(false);
  const kind = agent.kind ?? "rest";

  const run = async () => {
    setRunning(true);
    setAnswer("");
    try {
      const result = await apiRequest<{ content: string }>(`/api/llm/agents/${agent.id}/run`, {
        method: "POST",
        body: JSON.stringify({ prompt }),
      });
      setAnswer(result.content);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start justify-between gap-2">
        <span className="rounded-md bg-[#f0eefc] px-2 py-1 text-[10px] font-bold text-primary">
          {kind === "rest" ? "REST" : kind === "prompt" ? "PROMPT" : "COPILOT STUDIO"}
        </span>
        <span className="text-[10px] text-slate-500">{agent.visibility === "public" ? "공개" : "비공개"}</span>
      </div>
      <h2 className="mt-4 text-sm font-bold">{agent.name}</h2>
      <p className="mt-1 min-h-10 text-xs leading-5 text-muted">{agent.description || "설명이 없습니다."}</p>
      <p className="mt-2 text-[10px] text-slate-500">작성자 {agent.createdById ?? "시스템"} · {agent.stageId}</p>
      {kind === "rest" && <code className="mt-3 truncate text-[10px] text-slate-500">{agent.baseUrl}{agent.executionPath}</code>}
      {kind === "copilot-link" && agent.linkUrl && (
        <a className="mt-4 inline-flex h-9 items-center justify-center rounded-lg bg-primary px-3 text-xs font-semibold text-white" href={agent.linkUrl} target="_blank" rel="noopener noreferrer">
          Copilot에서 열기
        </a>
      )}
      {kind === "prompt" && (
        <div className="mt-4 grid gap-2">
          <span className="text-[10px] text-muted">모델 {agent.model} · Skill {(agent.skillIds ?? []).length}개 · 첨부 {(agent.attachments ?? []).length}개</span>
          <textarea
            className="min-h-20 rounded-lg border border-line px-3 py-2 text-xs outline-none focus:border-primary"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="이 Agent에게 실행할 요청을 입력하세요."
          />
          <Button tone="primary" disabled={running || !prompt.trim()} onClick={() => void run()}>
            {running ? "실행 중..." : "테스트 실행"}
          </Button>
          {answer && <pre className="max-h-64 whitespace-pre-wrap overflow-auto rounded-lg bg-slate-50 p-3 text-xs leading-5">{answer}</pre>}
        </div>
      )}
      <Button tone="danger" className="mt-auto pt-2" onClick={onDelete}>삭제</Button>
    </Card>
  );
}
