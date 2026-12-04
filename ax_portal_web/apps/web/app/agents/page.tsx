"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type {
  AgentAttachment,
  AgentAvailability,
  SkillBodyType,
  SkillHttpMethod,
} from "@workflow/shared";
import { Button, Card, Field } from "../../components/ui";
import { PageHeading } from "../../components/page-heading";
import { apiRequest } from "../../lib/api";
import { useAgents, useCreationHeaders, useSkills } from "../../lib/hooks";
import { ResourceComments } from "../../components/resource-comments";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary";
const textareaClass =
  "min-h-28 w-full resize-y rounded-lg border border-line bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-primary";

type AgentKind = "rest" | "prompt" | "copilot";
type OptionKey = "temperature" | "topP" | "frequencyPenalty" | "maxCompletionTokens";
type OptionState = { enabled: boolean; value: number };
type LlmStatus = {
  defaultModel: string;
  models: Array<{ id: string; label: string; provider: string }>;
  providers: {
    azure: { configured: boolean };
    claudeCli: { available: boolean; authenticated: boolean; message: string };
  };
};

const OPTION_META: Record<OptionKey, { label: string; hint: string; min: number; max: number; step: number }> = {
  temperature: { label: "temperature", hint: "출력 다양성 (0~2)", min: 0, max: 2, step: 0.1 },
  topP: { label: "top_p", hint: "누적 확률 샘플링 (0~1)", min: 0, max: 1, step: 0.05 },
  frequencyPenalty: { label: "frequency_penalty", hint: "반복 억제 (-2~2)", min: -2, max: 2, step: 0.1 },
  maxCompletionTokens: { label: "max_completion_tokens", hint: "최대 출력 토큰 (1~131072)", min: 1, max: 131072, step: 1024 },
};

const initialOptions: Record<OptionKey, OptionState> = {
  temperature: { enabled: false, value: 0.7 },
  topP: { enabled: false, value: 1 },
  frequencyPenalty: { enabled: false, value: 0 },
  maxCompletionTokens: { enabled: true, value: 16384 },
};

const copilotGuides = [
  {
    title: "LG LMS · Copilot 교육",
    href: "https://lg.lms.sapsf.com/learning/user/common/viewItemDetails.do?componentID=41759&targetStudentSysGUID=&componentTypeID=Online&fromSF=Y&revisionDate=1787634000000&actingAs=&menuGroup=Learning&menuItem=Cur&fromDeepLink=true&hideItemDetailsBackLink=true#/FF0A05A44B38C5FC19000D428377CEED",
  },
  { title: "New Copilot Studio 입문 가이드", href: "https://chichoi1991.github.io/Agent_Blog/chapters/newcs0-overview/" },
  {
    title: "LG LMS · Copilot 심화 교육",
    href: "https://lg.lms.sapsf.com/learning/user/common/viewItemDetails.do?componentID=39007&targetStudentSysGUID=&componentTypeID=Online&fromSF=Y&revisionDate=1778631060000&actingAs=&menuGroup=Learning&menuItem=Cur&fromDeepLink=true&hideItemDetailsBackLink=true#/A44F01676DF777D619000C42331520E8",
  },
];

function parseJsonRecord(value: string, label: string): Record<string, unknown> {
  if (!value.trim()) return {};
  const parsed: unknown = JSON.parse(value);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${label}은(는) JSON 객체 형식이어야 합니다.`);
  }
  return parsed as Record<string, unknown>;
}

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
  const router = useRouter();
  const creationHeaders = useCreationHeaders();
  const creating = usePathname() === "/agents/new";
  const { agents, loading, error, refresh } = useAgents();
  const {
    skills,
    loading: skillsLoading,
    error: skillsError,
    refresh: refreshSkills,
  } = useSkills();
  const [status, setStatus] = useState<LlmStatus | null>(null);
  const [kind, setKind] = useState<AgentKind>("rest");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [baseUrl, setBaseUrl] = useState("http://127.0.0.1:4326");
  const [executionPath, setExecutionPath] = useState("/run");
  const [httpMethod, setHttpMethod] = useState<SkillHttpMethod>("POST");
  const [headers, setHeaders] = useState("{}");
  const [queryParams, setQueryParams] = useState("{}");
  const [bodyType, setBodyType] = useState<SkillBodyType>("json");
  const [bodyTemplate, setBodyTemplate] = useState("");
  const [timeoutMs, setTimeoutMs] = useState(15000);
  const [inputSchema, setInputSchema] = useState("{}");
  const [outputSchema, setOutputSchema] = useState("{}");
  const [testInput, setTestInput] = useState("{}");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState("");
  const [model, setModel] = useState("");
  const [options, setOptions] = useState(initialOptions);
  const [systemPrompt, setSystemPrompt] = useState("");
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [attachments, setAttachments] = useState<AgentAttachment[]>([]);
  const [visibility, setVisibility] = useState<"public" | "private">("private");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [claudeAuthPending, setClaudeAuthPending] = useState(false);
  const [claudeAuthMessage, setClaudeAuthMessage] = useState("");

  useEffect(() => {
    if (!creating) return;
    void apiRequest<LlmStatus>("/api/llm/status")
      .then((value) => {
        setStatus(value);
        setModel((current) => current || value.defaultModel);
      })
      .catch((reason) => {
        setSaveError(reason instanceof Error ? reason.message : "모델 목록을 불러오지 못했습니다.");
      });
  }, [creating]);

  const loadLlmStatus = async () => {
    const value = await apiRequest<LlmStatus>("/api/llm/status");
    setStatus(value);
    setModel((current) => current || value.defaultModel);
  };

  const connectClaude = async () => {
    setClaudeAuthPending(true);
    setSaveError("");
    try {
      const auth = await apiRequest<{ url: string | null; message: string }>("/api/llm/claude/auth", {
        method: "POST",
      });
      setClaudeAuthMessage(auth.message);
      if (auth.url) window.open(auth.url, "_blank", "noopener,noreferrer");
      window.setTimeout(() => void loadLlmStatus(), 3000);
      window.setTimeout(() => void loadLlmStatus(), 10000);
    } catch (reason) {
      setSaveError(reason instanceof Error ? reason.message : "Claude 인증을 시작하지 못했습니다.");
    } finally {
      setClaudeAuthPending(false);
    }
  };

  const createAgent = async () => {
    setSaveError("");
    setSaving(true);
    try {
      const body = JSON.stringify({
          kind,
          name,
          description,
          visibility,
          ...(kind === "rest"
            ? {
                baseUrl,
                executionPath,
                httpMethod,
                restConfig: {
                  headers: parseJsonRecord(headers, "헤더"),
                  queryParams: parseJsonRecord(queryParams, "쿼리 파라미터"),
                  bodyType,
                  bodyTemplate,
                  timeoutMs,
                },
                inputSchema: parseJsonRecord(inputSchema, "입력 Schema"),
                outputSchema: parseJsonRecord(outputSchema, "출력 Schema"),
              }
            : {
                model,
                options: isClaudeModel
                  ? undefined
                  : Object.fromEntries(
                      (Object.keys(options) as OptionKey[])
                        .filter((key) => options[key].enabled)
                        .map((key) => [key, options[key].value]),
                    ),
                systemPrompt,
                skillIds: selectedSkills,
                attachments,
              }),
        });
      await apiRequest("/api/agents", {
        method: "POST",
        headers: creationHeaders(body),
        body,
      });
      setName("");
      setDescription("");
      setSystemPrompt("");
      setSelectedSkills([]);
      setAttachments([]);
      await refresh();
      router.push("/agents");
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

  const testRestAgent = async () => {
    setTesting(true);
    setTestResult("");
    try {
      const result = await apiRequest<unknown>("/api/agents/test-rest", {
        method: "POST",
        body: JSON.stringify({
          baseUrl,
          executionPath,
          httpMethod,
          restConfig: {
            headers: parseJsonRecord(headers, "헤더"),
            queryParams: parseJsonRecord(queryParams, "쿼리 파라미터"),
            bodyType,
            bodyTemplate,
            timeoutMs,
          },
          input: parseJsonRecord(testInput, "테스트 입력"),
        }),
      });
      setTestResult(JSON.stringify(result, null, 2));
    } catch (reason) {
      setTestResult(reason instanceof Error ? reason.message : "REST 호출 테스트에 실패했습니다.");
    } finally {
      setTesting(false);
    }
  };

  const valid =
    !!name.trim() &&
    (kind === "rest"
      ? !!baseUrl.trim() && !!executionPath.trim()
      : !!systemPrompt.trim() && !!model);
  const selectedModel = status?.models.find((item) => item.id === model);
  const isClaudeModel = selectedModel?.provider === "claude-cli";

  const updateOption = (key: OptionKey, patch: Partial<OptionState>) => {
    setOptions((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  };

  return (
    <>
      {(error || saveError) && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {saveError || error}
        </div>
      )}
      <PageHeading
        title={creating ? "Agent 만들기" : "Agents"}
        description="Agent를 직접 만들거나 REST API로 연동하고, Copilot Studio에서 만들 수 있습니다."
        action={creating
          ? <Button disabled={saving} onClick={() => router.push("/agents")}>목록으로</Button>
          : <Button tone="primary" onClick={() => router.push("/agents/new")}>+ Agent 만들기</Button>}
      />

      {creating ? (
      <Card className="mb-5 p-5">
        <h2 className="mb-4 font-bold">Agent 만들기</h2>
        <div className="mb-4 grid gap-3 md:grid-cols-3">
          {([
            ["prompt", "직접", "프롬프트, 모델, Skill, 첨부 파일로 구성합니다."],
            ["rest", "rest api 연동", "서비스 URL과 실행 경로를 호출합니다."],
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
          <button
            className={`rounded-xl border p-4 text-left ${
              kind === "copilot" ? "border-primary bg-[#f0eefc]" : "border-line hover:bg-slate-50"
            }`}
            onClick={() => setKind("copilot")}
            type="button"
          >
            <strong className="block text-sm">copilot studio로 만들기</strong>
            <span className="mt-1 block text-xs leading-5 text-muted">
              Agent 생성 방법과 교육 자료를 안내합니다.
            </span>
          </button>
        </div>

        {kind === "copilot" ? (
          <div className="grid gap-5">
            <div className="rounded-xl border border-line bg-slate-50 p-5">
              <h3 className="font-bold">Copilot Studio에서 Agent 만들기</h3>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-700">
                <li>Copilot Studio에 로그인한 뒤 <strong>Agents</strong> 메뉴에서 새 표준 Agent를 선택합니다.</li>
                <li>Agent 이름, 설명, 역할 및 지침을 작성하고 필요한 지식, 도구, 토픽을 설정합니다.</li>
                <li>에이전트 구축이 완료되면 테스트 후에 채널에 게시합니다.</li>
                <li>채널에 게시된 에이전트를 구성원에게 공유합니다.</li>
              </ol>
            </div>
            <div>
              <h3 className="mb-2 font-bold">교육 자료</h3>
              <div className="grid gap-2 md:grid-cols-3">
                {copilotGuides.map((guide) => (
                  <a
                    key={guide.href}
                    className="rounded-lg border border-line p-3 text-sm font-semibold text-primary hover:bg-slate-50"
                    href={guide.href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {guide.title} ↗
                  </a>
                ))}
              </div>
            </div>
            <a
              className="inline-flex h-10 w-fit items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-white"
              href="https://www.microsoft.com/ko-kr/copilot/products/copilot-studio"
              target="_blank"
              rel="noopener noreferrer"
            >
              Copilot Studio로 이동
            </a>
          </div>
        ) : (
        <>
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Name">
            <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="공개 범위">
            <select className={inputClass} value={visibility} onChange={(event) => setVisibility(event.target.value as "public" | "private")}>
              <option value="private">비공개 (나만)</option>
              <option value="public">공개 (모든 사용자)</option>
            </select>
          </Field>
        </div>
        <p className="mt-2 text-xs text-muted">ID는 등록 시 자동으로 생성됩니다.</p>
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
          <div className="mt-3 grid gap-4">
            <div className="grid gap-3 md:grid-cols-3">
              <Field label="서비스 주소">
                <input className={inputClass} type="url" value={baseUrl} onChange={(event) => setBaseUrl(event.target.value)} />
              </Field>
              <Field label="실행 경로">
                <input className={inputClass} value={executionPath} onChange={(event) => setExecutionPath(event.target.value)} />
              </Field>
              <Field label="HTTP 메서드">
                <select className={inputClass} value={httpMethod} onChange={(event) => setHttpMethod(event.target.value as SkillHttpMethod)}>
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                  <option value="PUT">PUT</option>
                  <option value="PATCH">PATCH</option>
                  <option value="DELETE">DELETE</option>
                </select>
              </Field>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="요청 헤더 (JSON)">
                <textarea className={`${textareaClass} min-h-20 font-mono text-xs`} value={headers} onChange={(event) => setHeaders(event.target.value)} />
              </Field>
              <Field label="고정 쿼리 파라미터 (JSON)">
                <textarea className={`${textareaClass} min-h-20 font-mono text-xs`} value={queryParams} onChange={(event) => setQueryParams(event.target.value)} />
              </Field>
              <Field label="본문 형식">
                <select className={inputClass} value={bodyType} disabled={httpMethod === "GET"} onChange={(event) => setBodyType(event.target.value as SkillBodyType)}>
                  <option value="none">없음</option>
                  <option value="json">JSON</option>
                  <option value="form">Form</option>
                  <option value="text">Text</option>
                </select>
              </Field>
              <Field label="타임아웃 (ms)">
                <input className={inputClass} type="number" min={1000} max={60000} step={1000} value={timeoutMs} onChange={(event) => setTimeoutMs(Number(event.target.value))} />
              </Field>
            </div>
            <Field label="본문 템플릿 (선택)">
              <textarea className={`${textareaClass} min-h-24 font-mono text-xs`} value={bodyTemplate} onChange={(event) => setBodyTemplate(event.target.value)} placeholder="비워두면 Workflow Agent 입력이 본문으로 전달됩니다." />
            </Field>
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="입력 JSON Schema">
                <textarea className={`${textareaClass} min-h-24 font-mono text-xs`} value={inputSchema} onChange={(event) => setInputSchema(event.target.value)} />
              </Field>
              <Field label="출력 JSON Schema">
                <textarea className={`${textareaClass} min-h-24 font-mono text-xs`} value={outputSchema} onChange={(event) => setOutputSchema(event.target.value)} />
              </Field>
            </div>
            <Field label="테스트 입력 (JSON)">
              <textarea className={`${textareaClass} min-h-24 font-mono text-xs`} value={testInput} onChange={(event) => setTestInput(event.target.value)} placeholder={'{"message":"hello"}'} />
            </Field>
            <div className="flex items-center gap-3">
              <Button disabled={testing || !baseUrl.trim() || !executionPath.trim()} onClick={() => void testRestAgent()}>
                {testing ? "호출 중..." : "REST 호출 테스트"}
              </Button>
              <span className="text-xs text-muted">현재 설정으로 실제 API를 한 번 호출합니다.</span>
            </div>
            {testResult && (
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-950 p-4 font-mono text-xs leading-5 text-slate-100">
                {testResult}
              </pre>
            )}
          </div>
        )}

        {kind === "prompt" && (
          <div className="mt-3 grid gap-4">
            <Field label="모델">
              <select className={inputClass} value={model} onChange={(event) => setModel(event.target.value)}>
                {(status?.models ?? []).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </Field>
            {status?.providers.claudeCli && (
              <div className="rounded-lg border border-line bg-slate-50 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className={status.providers.claudeCli.authenticated ? "text-emerald-700" : "text-amber-700"}>
                    {status.providers.claudeCli.message}
                  </span>
                  {!status.providers.claudeCli.authenticated && status.providers.claudeCli.available && (
                    <Button disabled={claudeAuthPending} onClick={() => void connectClaude()}>
                      {claudeAuthPending ? "인증 준비 중..." : "내 Claude 계정 연결"}
                    </Button>
                  )}
                  {!status.providers.claudeCli.available && (
                    <Button disabled={claudeAuthPending} onClick={() => void loadLlmStatus().catch((reason) =>
                      setSaveError(reason instanceof Error ? reason.message : "Claude 상태를 다시 확인하지 못했습니다.")
                    )}>
                      상태 다시 확인
                    </Button>
                  )}
                  {status.providers.claudeCli.authenticated && (
                    <Button onClick={() => void apiRequest("/api/llm/claude/auth", { method: "DELETE" }).then(loadLlmStatus)}>
                      Claude 연결 해제
                    </Button>
                  )}
                </div>
                {claudeAuthMessage && <p className="mt-2 text-xs text-slate-600">{claudeAuthMessage}</p>}
              </div>
            )}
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
              <h3 className="mb-2 text-xs font-semibold text-slate-600">LLM 옵션</h3>
              <div className="grid gap-3 md:grid-cols-2">
                {(Object.keys(OPTION_META) as OptionKey[]).map((key) => {
                  const meta = OPTION_META[key];
                  const state = options[key];
                  return (
                    <div key={key} className="grid gap-2 rounded-lg border border-line p-3">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={state.enabled}
                            disabled={isClaudeModel}
                            onChange={(event) => updateOption(key, { enabled: event.target.checked })}
                          />
                          <code className="text-xs">{meta.label}</code>
                        </label>
                        <input
                          type="number"
                          className="h-8 w-28 rounded-md border border-line bg-white px-2 text-right text-xs outline-none focus:border-primary disabled:bg-slate-50 disabled:text-slate-400"
                          disabled={!state.enabled || isClaudeModel}
                          min={meta.min}
                          max={meta.max}
                          step={meta.step}
                          value={state.value}
                          onChange={(event) => updateOption(key, { value: Number(event.target.value) })}
                        />
                      </div>
                      <input
                        type="range"
                        disabled={!state.enabled || isClaudeModel}
                        min={meta.min}
                        max={meta.max}
                        step={meta.step}
                        value={state.value}
                        onChange={(event) => updateOption(key, { value: Number(event.target.value) })}
                      />
                      <p className="text-xs text-muted">
                        {isClaudeModel ? "Claude CLI에서는 이 Azure 옵션을 지원하지 않습니다." : meta.hint}
                        {!isClaudeModel && !state.enabled && " · 사용 안 함: 요청에 보내지 않음"}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between gap-3">
                <div className="text-xs font-semibold text-slate-600">Skills에서 불러오기</div>
                <Button disabled={skillsLoading} onClick={() => void refreshSkills()}>
                  {skillsLoading ? "불러오는 중..." : "Skill 목록 새로고침"}
                </Button>
              </div>
              <p className="mb-2 text-xs text-muted">
                Skills에서 만든 항목을 선택하면 파일 첨부와 함께 Agent에 연결됩니다.
              </p>
              {skillsError && (
                <p className="mb-2 text-xs text-red-700" role="alert">{skillsError}</p>
              )}
              <div className="grid gap-2 md:grid-cols-2">
                {skills.map((skill) => (
                  <label key={skill.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      disabled={skill.kind === "mapping"}
                      checked={selectedSkills.includes(skill.id)}
                      onChange={(event) =>
                        setSelectedSkills((current) =>
                          event.target.checked
                            ? [...current, skill.id]
                            : current.filter((id) => id !== skill.id),
                        )
                      }
                    />
                    <span>
                      <span className="block">{skill.name}</span>
                      {skill.kind === "mapping" && <span className="block text-xs text-muted">Workflow 변환 노드 전용</span>}
                      {skill.description && <span className="block text-xs text-muted">{skill.description}</span>}
                    </span>
                  </label>
                ))}
                {!skillsLoading && !skillsError && skills.length === 0 && (
                  <span className="text-xs text-muted">Skills에서 먼저 Skill을 등록해 주세요.</span>
                )}
              </div>
            </div>
            <Field label="Skill / 참조 파일 추가 (텍스트/JSON/CSV/Markdown)">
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

        <div className="mt-5 flex items-center gap-3">
          <Button tone="primary" disabled={saving || !valid} onClick={() => void createAgent()}>
            {saving ? "등록 중..." : "Agent 등록"}
          </Button>
          <Button disabled={saving} onClick={() => router.push("/agents")}>취소</Button>
          {kind === "prompt" && status?.providers.claudeCli && !status.providers.claudeCli.authenticated && model.startsWith("claude-cli") && (
            <span className="text-xs text-amber-700">
              위의 “내 Claude 계정 연결”에서 개인 인증을 완료해 주세요.
            </span>
          )}
        </div>
        </>
        )}
      </Card>
      ) : (
      <Card>
        {loading ? (
          <div className="py-16 text-center text-sm text-muted">불러오는 중...</div>
        ) : agents.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted">첫 Agent를 만들어보세요.</div>
        ) : agents.map((agent) => (
          <AgentCard key={agent.id} agent={agent} onDelete={() => void deleteAgent(agent)} />
        ))}
      </Card>
      )}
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
    <div id={agent.id} className="flex scroll-mt-6 flex-col border-b border-line p-5 last:border-0">
      <div className="flex items-start justify-between gap-2">
        <span className="rounded-md bg-[#f0eefc] px-2 py-1 text-[10px] font-bold text-primary">
          {kind === "rest" ? "REST" : kind === "prompt" ? "PROMPT" : "COPILOT STUDIO"}
        </span>
        <span className="text-[10px] text-slate-500">{agent.visibility === "public" ? "공개" : "비공개"}</span>
      </div>
      <h2 className="mt-4 text-sm font-bold">{agent.name}</h2>
      <p className="mt-1 min-h-10 text-xs leading-5 text-muted">{agent.description || "설명이 없습니다."}</p>
      <p className="mt-2 text-[10px] text-slate-500">작성자 {agent.createdById ?? "시스템"}</p>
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
      <ResourceComments targetType="agent" targetId={agent.id} />
    </div>
  );
}
