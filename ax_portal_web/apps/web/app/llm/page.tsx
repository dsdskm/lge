"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Card, Field } from "../../components/ui";
import { PageHeading } from "../../components/page-heading";
import { apiRequest } from "../../lib/api";
import { useSkills } from "../../lib/hooks";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary disabled:bg-slate-50 disabled:text-slate-400";
const textareaClass =
  "w-full resize-y rounded-lg border border-line bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-primary";

interface LlmModelOption {
  id: string;
  label: string;
  provider: "azure" | "claude-cli";
}

interface LlmStatus {
  endpoint: string;
  defaultModel: string;
  models: LlmModelOption[];
  providers: {
    azure: { configured: boolean };
    claudeCli: { available: boolean; authenticated: boolean; message: string };
  };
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
  resolvedModel?: string;
  content: string;
  finishReason: string | null;
  rounds: number;
  toolCalls: SkillCallLog[];
  usage: { promptTokens: number; completionTokens: number; totalTokens: number } | null;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  result?: LlmRunResult;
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
  const [claudeAuthUrl, setClaudeAuthUrl] = useState("");
  const [claudeAuthPending, setClaudeAuthPending] = useState(false);
  const [claudeAuthMessage, setClaudeAuthMessage] = useState("");
  const [model, setModel] = useState("");
  const [system, setSystem] = useState("");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [options, setOptions] = useState(initialOptions);
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, running]);

  const refreshAll = async () => {
    await Promise.all([loadStatus(), refreshSkills()]);
  };

  const connectClaude = async () => {
    setClaudeAuthPending(true);
    setStatusError("");
    try {
      const auth = await apiRequest<{ url: string | null; message: string }>("/api/llm/claude/auth", {
        method: "POST",
      });
      setClaudeAuthMessage(auth.message);
      setClaudeAuthUrl(auth.url ?? "");
      await loadStatus();
    } catch (reason) {
      setStatusError(reason instanceof Error ? reason.message : "Claude 인증을 시작하지 못했습니다.");
    } finally {
      setClaudeAuthPending(false);
    }
  };

  const disconnectClaude = async () => {
    await apiRequest("/api/llm/claude/auth", { method: "DELETE" });
    setClaudeAuthUrl("");
    await loadStatus();
  };

  const updateOption = (key: OptionKey, patch: Partial<OptionState>) => {
    setOptions((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  };

  const toggleSkill = (id: string) => {
    setSelectedSkills((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const userMessage = input.trim();
    if (!userMessage || !canSend) return;

    const nextMessages: ChatMessage[] = [
      ...messages,
      { id: crypto.randomUUID(), role: "user", content: userMessage },
    ];
    setMessages(nextMessages);
    setInput("");
    setRunning(true);
    setRunError("");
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
          messages: nextMessages.map(({ role, content }) => ({ role, content })),
          model,
          options: isClaudeModel ? undefined : sampling,
          skillIds: selectedSkills,
        }),
      });
      setMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: "assistant", content: response.content, result: response },
      ]);
    } catch (reason) {
      setMessages((current) => current.filter((message) => message.id !== nextMessages.at(-1)?.id));
      setRunError(reason instanceof Error ? reason.message : "실행에 실패했습니다.");
      setInput(userMessage);
    } finally {
      setRunning(false);
    }
  };

  const callableSkills = skills.filter((skill) => skill.kind === "rest");
  const selectedModel = status?.models.find((item) => item.id === model);
  const providerConfigured =
    selectedModel?.provider === "claude-cli"
      ? status?.providers.claudeCli.authenticated
      : status?.providers.azure.configured;
  const isClaudeModel = selectedModel?.provider === "claude-cli";
  const canSend = !!providerConfigured && !!input.trim() && !running;
  const startNewChat = () => {
    if (running) return;
    setMessages([]);
    setRunError("");
  };

  return (
    <>
      <PageHeading
        title="LLM"
        description="Azure OpenAI 또는 Claude Code CLI 모델을 선택하고 REST Skill을 도구로 호출합니다."
        action={<Button onClick={() => void refreshAll()}>새로고침</Button>}
      />

      <Card className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 p-5 text-sm">
        {statusError ? (
          <span className="text-red-700">{statusError}</span>
        ) : !status ? (
          <span className="text-muted">상태를 불러오는 중...</span>
        ) : (
          <>
            <span className={status.providers.azure.configured ? "font-semibold text-emerald-600" : "font-semibold text-red-600"}>
              {status.providers.azure.configured ? "Azure API 키 설정됨" : "Azure API 키 없음"}
            </span>
            <span className={status.providers.claudeCli.authenticated ? "font-semibold text-emerald-600" : "font-semibold text-amber-600"}>
              {status.providers.claudeCli.message}
            </span>
            {!status.providers.claudeCli.authenticated &&
              status.providers.claudeCli.available && (
                <button
                  className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  disabled={claudeAuthPending}
                  onClick={() => void connectClaude()}
                  type="button"
                >
                  {claudeAuthPending ? "인증 준비 중..." : "내 Claude 계정 연결"}
                </button>
              )}
            {!status.providers.claudeCli.available && (
              <span className="text-xs text-red-600">
                Claude CLI가 준비되지 않았습니다. 포털 관리자에게 API 서비스 설치를 확인해 주세요.
              </span>
            )}
            {claudeAuthUrl && !status.providers.claudeCli.authenticated && (
              <a
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white"
                href={claudeAuthUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  window.setTimeout(() => void loadStatus(), 3000);
                  window.setTimeout(() => void loadStatus(), 10000);
                }}
              >
                Claude 인증 페이지 열기
              </a>
            )}
            {claudeAuthMessage && <span className="text-xs text-slate-600">{claudeAuthMessage}</span>}
            {status.providers.claudeCli.authenticated && (
              <button
                className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold hover:bg-slate-50"
                onClick={() => void disconnectClaude()}
                type="button"
              >
                Claude 연결 해제
              </button>
            )}
            <code className="text-xs text-slate-500">{status.endpoint}</code>
          </>
        )}
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="flex h-[75vh] min-h-[480px] max-h-[900px] flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <h2 className="font-bold">대화</h2>
              <p className="mt-1 text-xs text-muted">대화 내용은 새로고침하면 초기화됩니다.</p>
            </div>
            <Button disabled={messages.length === 0 || running} onClick={startNewChat}>새 대화</Button>
          </div>

          <div
            className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5"
            role="log"
            aria-live="polite"
            aria-label="채팅 메시지"
          >
            {messages.length === 0 ? (
              <div className="flex min-h-[42vh] flex-col items-center justify-center px-4 text-center">
                <h3 className="text-lg font-semibold">무엇을 도와드릴까요?</h3>
                <p className="mt-2 max-w-md text-sm leading-6 text-muted">
                  아래 입력창에서 메시지를 보내세요. 이어서 질문하면 앞선 대화도 함께 전달됩니다.
                </p>
              </div>
            ) : messages.map((message) => (
              <div
                key={message.id}
                className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`w-fit max-w-[90%] rounded-2xl px-4 py-3 ${
                    message.role === "user"
                      ? "rounded-br-md bg-primary text-white"
                      : "rounded-bl-md border border-line bg-slate-50 text-ink"
                  }`}
                >
                  <div className={`mb-1 text-xs font-semibold ${message.role === "user" ? "text-white/75" : "text-muted"}`}>
                    {message.role === "user" ? "나" : "Assistant"}
                  </div>
                  <div className="whitespace-pre-wrap break-words text-sm leading-6">{message.content}</div>
                  {message.result && (
                    <div className="mt-3 grid gap-2 border-t border-slate-200 pt-2">
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
                        <span>
                          모델{" "}
                          {message.result.resolvedModel ??
                            status?.models.find((item) => item.id === message.result?.model)?.label ??
                            message.result.model}
                        </span>
                        <span>라운드 {message.result.rounds}</span>
                        {message.result.usage && (
                          <span>
                            토큰 입력 {message.result.usage.promptTokens} · 출력{" "}
                            {message.result.usage.completionTokens} · 합계 {message.result.usage.totalTokens}
                          </span>
                        )}
                      </div>
                      {message.result.toolCalls.length > 0 && (
                        <details className="text-xs">
                          <summary className="cursor-pointer font-semibold">
                            Skill 호출 기록 ({message.result.toolCalls.length})
                          </summary>
                          <div className="mt-2 grid gap-2">
                            {message.result.toolCalls.map((call) => (
                              <div key={call.id} className="rounded-lg border border-line bg-white p-3">
                                <span className="font-semibold">{call.name}</span>{" "}
                                <span className={call.ok ? "text-emerald-600" : "text-red-600"}>
                                  {call.ok ? "성공" : "실패"}
                                  {call.status !== null ? ` (HTTP ${call.status})` : ""}
                                </span>
                                <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-words">
                                  인자: {JSON.stringify(call.arguments, null, 2)}
                                </pre>
                                <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words">
                                  {typeof call.body === "string" ? call.body : JSON.stringify(call.body, null, 2)}
                                </pre>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {running && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-md border border-line bg-slate-50 px-4 py-3 text-sm text-muted">
                  답변을 작성하고 있습니다...
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <form className="border-t border-line p-4" onSubmit={(event) => void sendMessage(event)}>
            {runError && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {runError}
              </div>
            )}
            {!providerConfigured && status && (
              <p className="mb-3 text-xs text-red-600">
                {selectedModel?.provider === "claude-cli"
                  ? status.providers.claudeCli.message
                  : "Azure API 키가 없어 실행할 수 없습니다."}
              </p>
            )}
            <div className="flex items-end gap-3">
              <textarea
                className={`${textareaClass} max-h-48 min-h-12 flex-1`}
                maxLength={100000}
                rows={2}
                value={input}
                disabled={running}
                placeholder="메시지를 입력하세요. Enter로 전송, Shift+Enter로 줄바꿈"
                aria-label="메시지 입력"
                onChange={(event) => setInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <Button tone="primary" disabled={!canSend} type="submit">
                {running ? "전송 중..." : "전송"}
              </Button>
            </div>
          </form>
        </Card>

        <div className="grid h-fit gap-5">
          <Card className="p-5">
            <details>
              <summary className="cursor-pointer font-bold">System 지침 (선택)</summary>
              <textarea
                className={`${textareaClass} mt-3 min-h-24`}
                maxLength={8000}
                value={system}
                placeholder="예: 답변은 한국어로, 근거가 없는 수치는 추정치로 표시하세요."
                onChange={(event) => setSystem(event.target.value)}
              />
              <p className="mt-2 text-xs text-muted">현재 대화의 모든 요청에 적용됩니다.</p>
            </details>
          </Card>

          <Card className="p-5">
            <h2 className="mb-4 font-bold">모델</h2>
            <Field label="모델">
              <select className={inputClass} value={model} onChange={(event) => setModel(event.target.value)}>
                {(status?.models ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </Field>
            <p className="mt-2 text-xs text-muted">
              {isClaudeModel
                ? model === "claude-cli"
                  ? "구독 기본값은 현재 Opus 5.5이며, 조직 설정이 다르면 실행 결과에 실제 모델이 표시됩니다."
                  : "CLI 별칭은 계정과 CLI 버전에 따라 실제 모델로 해석되며, 실행 결과에 실제 모델이 표시됩니다."
                : "api_version 은 모델별로 서버에서 고정됩니다."}
            </p>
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
