"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, Field } from "../../components/ui";
import { PageHeading } from "../../components/page-heading";
import { apiRequest } from "../../lib/api";
import { useSkills } from "../../lib/hooks";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary disabled:bg-slate-50 disabled:text-slate-400";
const textareaClass =
  "w-full resize-y rounded-lg border border-line bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-primary";

interface LlmStatus {
  configured: boolean;
  endpoint: string;
  defaultModel: string;
  models: string[];
}

interface SkillCallLog {
  id: string;
  skillId: string | null;
  name: string;
  arguments: unknown;
  ok: boolean;
  status: number | null;
  body: unknown;
}

interface LlmRunResult {
  model: string;
  content: string;
  finishReason: string | null;
  rounds: number;
  toolCalls: SkillCallLog[];
  usage: { promptTokens: number; completionTokens: number; totalTokens: number } | null;
}

type OptionKey = "temperature" | "topP" | "frequencyPenalty" | "maxCompletionTokens";
interface OptionState {
  enabled: boolean;
  value: number;
}

const OPTION_META: Record<OptionKey, { label: string; hint: string; min: number; max: number; step: number }> = {
  temperature: { label: "temperature", hint: "출력 다양성 (0~2)", min: 0, max: 2, step: 0.1 },
  topP: { label: "top_p", hint: "누적 확률 샘플링 (0~1)", min: 0, max: 1, step: 0.05 },
  frequencyPenalty: { label: "frequency_penalty", hint: "반복 억제 (-2~2)", min: -2, max: 2, step: 0.1 },
  maxCompletionTokens: { label: "max_completion_tokens", hint: "최대 출력 토큰 (1~131072)", min: 1, max: 131072, step: 1024 },
};

const initialOptions: Record<OptionKey, OptionState> = {
  // 사용 안 함이면 요청에 아예 넣지 않는다.
  temperature: { enabled: false, value: 0.7 },
  topP: { enabled: false, value: 1 },
  frequencyPenalty: { enabled: false, value: 0 },
  maxCompletionTokens: { enabled: true, value: 16384 },
};

export default function LlmPage() {
  const { skills, refresh: refreshSkills } = useSkills();
  const [status, setStatus] = useState<LlmStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  const [model, setModel] = useState("");
  const [system, setSystem] = useState("");
  const [user, setUser] = useState("");
  const [options, setOptions] = useState(initialOptions);
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState("");
  const [result, setResult] = useState<LlmRunResult | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const next = await apiRequest<LlmStatus>("/api/llm/status");
      setStatus(next);
      setStatusError("");
      setModel((current) => current || next.defaultModel);
    } catch (reason) {
      setStatusError(reason instanceof Error ? reason.message : "LLM 상태를 불러오지 못했습니다.");
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const refreshAll = async () => {
    await Promise.all([loadStatus(), refreshSkills()]);
  };

  const updateOption = (key: OptionKey, patch: Partial<OptionState>) => {
    setOptions((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  };

  const toggleSkill = (id: string) => {
    setSelectedSkills((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const run = async () => {
    setRunning(true);
    setRunError("");
    setResult(null);
    try {
      const sampling = Object.fromEntries(
        (Object.keys(options) as OptionKey[])
          .filter((key) => options[key].enabled)
          .map((key) => [key, options[key].value]),
      );
      const response = await apiRequest<LlmRunResult>("/api/llm/run", {
        method: "POST",
        body: JSON.stringify({
          system: system.trim() || undefined,
          user,
          model,
          options: sampling,
          skillIds: selectedSkills,
        }),
      });
      setResult(response);
    } catch (reason) {
      setRunError(reason instanceof Error ? reason.message : "실행에 실패했습니다.");
    } finally {
      setRunning(false);
    }
  };

  const callableSkills = skills.filter((skill) => skill.kind === "rest");
  const canRun = !!status?.configured && !!user.trim() && !running;

  return (
    <>
      <PageHeading
        title="LLM"
        description="Azure OpenAI 모델을 선택하고, 선택한 REST Skill을 도구로 호출하게 합니다."
        action={<Button onClick={() => void refreshAll()}>새로고침</Button>}
      />

      <Card className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 p-5 text-sm">
        {statusError ? (
          <span className="text-red-700">{statusError}</span>
        ) : !status ? (
          <span className="text-muted">상태를 불러오는 중...</span>
        ) : (
          <>
            <span className={status.configured ? "font-semibold text-emerald-600" : "font-semibold text-red-600"}>
              {status.configured ? "API 키 설정됨" : "API 키 없음 (.env 의 AZURE_OPENAI_API_KEY 를 설정하세요)"}
            </span>
            <code className="text-xs text-slate-500">{status.endpoint}</code>
          </>
        )}
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid gap-5">
          <Card className="p-5">
            <h2 className="mb-4 font-bold">요청</h2>
            <div className="grid gap-4">
              <Field label="System 지침 (선택)">
                <textarea
                  className={`${textareaClass} min-h-20`}
                  maxLength={8000}
                  value={system}
                  placeholder="예: 답변은 한국어로, 근거가 없는 수치는 추정치로 표시하세요."
                  onChange={(event) => setSystem(event.target.value)}
                />
              </Field>
              <Field label="User 입력">
                <textarea
                  className={`${textareaClass} min-h-32`}
                  maxLength={100000}
                  value={user}
                  placeholder="모델에 보낼 질문이나 작업 내용을 입력하세요."
                  onChange={(event) => setUser(event.target.value)}
                />
              </Field>
              <div className="flex items-center gap-3">
                <Button tone="primary" disabled={!canRun} onClick={() => void run()}>
                  {running ? "실행 중..." : "실행"}
                </Button>
                {!status?.configured && status && (
                  <span className="text-xs text-red-600">API 키가 없어 실행할 수 없습니다.</span>
                )}
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="mb-4 font-bold">결과</h2>
            {runError && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{runError}</div>
            )}
            {!result && !runError && <p className="text-sm text-muted">실행 결과가 여기에 표시됩니다.</p>}
            {result && (
              <div className="grid gap-4">
                <pre className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-4 text-sm leading-6">
                  {result.content}
                </pre>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
                  <span>모델 {result.model}</span>
                  <span>라운드 {result.rounds}</span>
                  <span>종료 사유 {result.finishReason ?? "-"}</span>
                  {result.usage && (
                    <span>
                      토큰 입력 {result.usage.promptTokens} · 출력 {result.usage.completionTokens} · 합계{" "}
                      {result.usage.totalTokens}
                    </span>
                  )}
                </div>
                {result.toolCalls.length > 0 && (
                  <div className="grid gap-2">
                    <h3 className="text-sm font-semibold">Skill 호출 기록</h3>
                    {result.toolCalls.map((call) => (
                      <details key={call.id} className="rounded-lg border border-line p-3 text-sm">
                        <summary className="cursor-pointer">
                          <span className="font-semibold">{call.name}</span>{" "}
                          <span className={call.ok ? "text-emerald-600" : "text-red-600"}>
                            {call.ok ? "성공" : "실패"}
                            {call.status !== null ? ` (HTTP ${call.status})` : ""}
                          </span>
                        </summary>
                        <p className="mt-3 text-xs text-muted">인자</p>
                        <pre className="max-h-48 overflow-auto rounded-md bg-slate-50 p-3 text-xs">
                          {JSON.stringify(call.arguments, null, 2)}
                        </pre>
                        <p className="mt-3 text-xs text-muted">응답</p>
                        <pre className="max-h-64 overflow-auto rounded-md bg-slate-50 p-3 text-xs">
                          {typeof call.body === "string" ? call.body : JSON.stringify(call.body, null, 2)}
                        </pre>
                      </details>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>

        <div className="grid h-fit gap-5">
          <Card className="p-5">
            <h2 className="mb-4 font-bold">모델</h2>
            <Field label="Deployment (모델)">
              <select className={inputClass} value={model} onChange={(event) => setModel(event.target.value)}>
                {(status?.models ?? []).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </Field>
            <p className="mt-2 text-xs text-muted">api_version 은 모델별로 서버에서 고정됩니다.</p>
          </Card>

          <Card className="p-5">
            <h2 className="mb-4 font-bold">옵션</h2>
            <div className="grid gap-3">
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
                          onChange={(event) => updateOption(key, { enabled: event.target.checked })}
                        />
                        <code className="text-xs">{meta.label}</code>
                      </label>
                      <input
                        type="number"
                        className="h-8 w-28 rounded-md border border-line bg-white px-2 text-right text-xs outline-none focus:border-primary disabled:bg-slate-50 disabled:text-slate-400"
                        disabled={!state.enabled}
                        min={meta.min}
                        max={meta.max}
                        step={meta.step}
                        value={state.value}
                        onChange={(event) => updateOption(key, { value: Number(event.target.value) })}
                      />
                    </div>
                    <input
                      type="range"
                      disabled={!state.enabled}
                      min={meta.min}
                      max={meta.max}
                      step={meta.step}
                      value={state.value}
                      onChange={(event) => updateOption(key, { value: Number(event.target.value) })}
                    />
                    <p className="text-xs text-muted">
                      {meta.hint}
                      {!state.enabled && " · 사용 안 함: 요청에 보내지 않음"}
                    </p>
                  </div>
                );
              })}
            </div>
          </Card>

          <Card className="p-5">
            <h2 className="mb-1 font-bold">Skill 도구</h2>
            <p className="mb-4 text-xs leading-5 text-muted">
              선택한 REST Skill 을 모델이 필요할 때 호출합니다. 입출력 매핑 Skill 은 Workflow 안에서만 동작하므로 제외됩니다.
            </p>
            {callableSkills.length === 0 ? (
              <p className="text-sm text-muted">등록된 REST Skill 이 없습니다.</p>
            ) : (
              <div className="grid gap-2">
                {callableSkills.map((skill) => (
                  <label
                    key={skill.id}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 text-sm hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={selectedSkills.includes(skill.id)}
                      onChange={() => toggleSkill(skill.id)}
                    />
                    <span className="min-w-0">
                      <span className="block font-semibold">{skill.name}</span>
                      <span className="block truncate text-xs text-muted">{skill.description || "설명이 없습니다."}</span>
                      <code className="block truncate text-[10px] text-slate-500">
                        {skill.httpMethod} {skill.baseUrl}
                        {skill.executionPath}
                      </code>
                    </span>
                  </label>
                ))}
              </div>
            )}
            <p className="mt-3 text-xs text-muted">선택됨 {selectedSkills.length}개 · 한 번의 실행에서 최대 5라운드까지 호출합니다.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
