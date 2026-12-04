"use client";

import { useCallback, useEffect, useState } from "react";
import type { AccountRole, PortalAccount, PortalMenu } from "@workflow/shared";
import { PageHeading } from "../../components/page-heading";
import { Button, Card } from "../../components/ui";
import { usePortalSession } from "../../components/portal-context";
import { apiRequest } from "../../lib/api";

const inputClass = "h-9 rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary";
const formatTime = (value: string) => new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium", timeStyle: "short",
}).format(new Date(value));

interface LlmRunHistory {
  id: string;
  resourceId: string;
  actorId: string;
  actorProfile: { name?: string; mail?: string; department?: string };
  snapshot: {
    status?: "succeeded" | "failed";
    model?: string | null;
    error?: string;
    request?: { system?: string; messages?: Array<{ role: string; content: string }> };
    result?: { content?: string; usage?: unknown };
  };
  createdAt: string;
}

interface ChatSettings {
  enabled: boolean;
  searchCatalog: boolean;
  welcomeMessage: string;
  systemInstructions: string;
  modelPreference: "auto" | "claude" | "azure";
}

export default function AdminPage() {
  const { user, menus, setMenus } = usePortalSession();
  const [accounts, setAccounts] = useState<PortalAccount[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [llmRuns, setLlmRuns] = useState<LlmRunHistory[]>([]);
  const [runsLoading, setRunsLoading] = useState(true);
  const [chatSettings, setChatSettings] = useState<ChatSettings | null>(null);
  const [chatSaving, setChatSaving] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setAccounts(await apiRequest<PortalAccount[]>("/api/admin/accounts"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "계정을 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const refreshLlmRuns = useCallback(async () => {
    setRunsLoading(true);
    try {
      setLlmRuns(await apiRequest<LlmRunHistory[]>("/api/admin/llm-runs"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "LLM 호출 이력을 불러오지 못했습니다.");
    } finally {
      setRunsLoading(false);
    }
  }, []);

  useEffect(() => { void refreshLlmRuns(); }, [refreshLlmRuns]);

  useEffect(() => {
    void apiRequest<ChatSettings>("/api/admin/chat-settings")
      .then(setChatSettings)
      .catch((reason) => setError(reason instanceof Error ? reason.message : "챗봇 설정을 불러오지 못했습니다."));
  }, []);

  const saveChatSettings = async () => {
    if (!chatSettings) return;
    setChatSaving(true);
    try {
      setChatSettings(await apiRequest<ChatSettings>("/api/admin/chat-settings", {
        method: "PATCH",
        body: JSON.stringify(chatSettings),
      }));
      setNotice("포털 챗봇 설정을 저장했습니다.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "챗봇 설정을 저장하지 못했습니다.");
    } finally {
      setChatSaving(false);
    }
  };

  const updateAccount = async (account: PortalAccount, value: { role?: AccountRole; isActive?: boolean }) => {
    setBusy(`account:${account.id}`);
    setError("");
    setNotice("");
    try {
      const updated = await apiRequest<PortalAccount>(`/api/admin/accounts/${encodeURIComponent(account.id)}`, {
        method: "PATCH", body: JSON.stringify(value),
      });
      setAccounts((current) => current.map((item) => item.id === updated.id ? updated : item));
      setNotice(`${updated.name || updated.id} 계정을 변경했습니다.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "계정을 변경하지 못했습니다.");
    } finally {
      setBusy("");
    }
  };

  const deleteAccount = async (account: PortalAccount) => {
    if (!window.confirm(`"${account.name || account.id}" 계정을 삭제할까요?\n작성 자료와 감사 기록은 유지됩니다. 다음 AD 로그인 시 일반 계정으로 다시 등록됩니다.\n접속을 차단하려면 삭제 대신 비활성화를 사용하세요.`)) return;
    setBusy(`account:${account.id}`);
    setError("");
    setNotice("");
    try {
      await apiRequest(`/api/admin/accounts/${encodeURIComponent(account.id)}`, { method: "DELETE" });
      setAccounts((current) => current.filter((item) => item.id !== account.id));
      setNotice("계정을 삭제했습니다.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "계정을 삭제하지 못했습니다.");
    } finally {
      setBusy("");
    }
  };

  const updateMenu = async (menu: PortalMenu, visible: boolean) => {
    setBusy(`menu:${menu.id}`);
    setError("");
    setNotice("");
    try {
      setMenus(await apiRequest<PortalMenu[]>(`/api/admin/menus/${menu.id}`, {
        method: "PATCH", body: JSON.stringify({ visible }),
      }));
      setNotice(`${menu.label} 메뉴를 ${visible ? "표시했습니다" : "숨겼습니다"}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "메뉴를 변경하지 못했습니다.");
    } finally {
      setBusy("");
    }
  };

  const query = search.trim().toLowerCase();
  const filtered = accounts.filter((account) =>
    [account.id, account.name, account.mail, account.department].some((value) => value.toLowerCase().includes(query)));

  return (
    <>
      <PageHeading title="관리자" description="탭 메뉴 표시와 계정 권한·접속 상태를 관리합니다." />
      {error && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700" role="alert">{error}</p>}
      {notice && <p className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800" role="status">{notice}</p>}

      <Card className="mb-6 p-5">
        <h2 className="mb-2 font-bold">탭 메뉴 관리</h2>
        <p className="mb-4 text-xs leading-5 text-muted">
          모든 계정의 메뉴 표시에 동일하게 적용됩니다. 숨겨도 직접 URL 접속은 허용됩니다.
          관리자 메뉴는 마스터에게 항상 표시됩니다.
        </p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {menus.map((menu) => (
            <label key={menu.id} className="flex items-center justify-between gap-3 rounded-lg border border-line px-4 py-3 text-sm">
              <span>{menu.label}<span className="ml-2 text-xs text-muted">{menu.href}</span></span>
              <span className="flex items-center gap-2 text-xs">
                {menu.visible ? "표시" : "숨김"}
                <input aria-label={`${menu.label} 메뉴 표시`} type="checkbox" checked={menu.visible}
                  disabled={Boolean(busy)} onChange={(event) => void updateMenu(menu, event.target.checked)} />
              </span>
            </label>
          ))}
        </div>
      </Card>

      <Card className="mb-6 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold">계정 관리 <span className="text-sm font-normal text-muted">({accounts.length})</span></h2>
          <div className="flex flex-wrap gap-2">
            <input aria-label="계정 검색" className={inputClass} placeholder="이름·아이디·이메일·부서 검색"
              value={search} onChange={(event) => setSearch(event.target.value)} />
            <Button disabled={loading || Boolean(busy)} onClick={() => void refresh()}>새로고침</Button>
          </div>
        </div>
        <p className="mb-4 text-xs leading-5 text-muted">
          계정은 로그인 시 자동 등록됩니다. 비활성화하면 기존 세션도 차단됩니다.
          고정 마스터와 현재 로그인한 계정은 강등·비활성화·삭제할 수 없습니다.
        </p>
        {loading ? <p className="py-8 text-center text-sm text-muted">계정을 불러오는 중입니다.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-left text-xs">
              <thead className="border-b border-line bg-slate-50 text-slate-500">
                <tr>{["계정", "부서", "권한", "상태", "마지막 로그인", "관리"].map((label) => <th className="px-3 py-3 font-semibold" key={label}>{label}</th>)}</tr>
              </thead>
              <tbody>
                {filtered.map((account) => {
                  const protectedAccount = account.isProtectedMaster || account.id === user.id;
                  return (
                    <tr key={account.id} className="border-b border-line last:border-0">
                      <td className="px-3 py-4">
                        <div className="font-semibold">{account.name || account.id} {account.isProtectedMaster && <span className="text-[10px] text-primary">고정 마스터</span>}</div>
                        <div className="mt-1 text-muted">{account.mail || account.id}</div>
                      </td>
                      <td className="px-3 py-4">{account.department || "—"}</td>
                      <td className="px-3 py-4">
                        <select aria-label={`${account.id} 권한`} className={inputClass} value={account.role}
                          disabled={protectedAccount || Boolean(busy)}
                          onChange={(event) => {
                            const role = event.target.value;
                            if (role === "master" || role === "user") void updateAccount(account, { role });
                          }}>
                          <option value="user">일반</option><option value="master">마스터</option>
                        </select>
                      </td>
                      <td className={`px-3 py-4 ${account.isActive ? "text-emerald-700" : "text-red-700"}`}>{account.isActive ? "활성" : "비활성"}</td>
                      <td className="px-3 py-4">{formatTime(account.lastLoginAt)}</td>
                      <td className="px-3 py-4">
                        <div className="flex gap-2">
                          <Button disabled={protectedAccount || Boolean(busy)}
                            onClick={() => void updateAccount(account, { isActive: !account.isActive })}>
                            {account.isActive ? "비활성화" : "활성화"}
                          </Button>
                          <Button tone="danger" disabled={protectedAccount || Boolean(busy)}
                            onClick={() => void deleteAccount(account)}>삭제</Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!filtered.length && <tr><td className="px-3 py-8 text-center text-muted" colSpan={6}>표시할 계정이 없습니다.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="mb-6 p-5">
        <h2 className="mb-1 font-bold">포털 챗봇 설정</h2>
        <p className="mb-4 text-xs text-muted">외부 검색은 항상 비활성화되며, 포털에 등록된 내부 자료만 답변에 사용합니다.</p>
        {!chatSettings ? <p className="py-4 text-sm text-muted">설정을 불러오는 중입니다.</p> : (
          <div className="grid gap-4">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={chatSettings.enabled}
                onChange={(event) => setChatSettings({ ...chatSettings, enabled: event.target.checked })} />
              챗봇 활성화
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={chatSettings.searchCatalog}
                onChange={(event) => setChatSettings({ ...chatSettings, searchCatalog: event.target.checked })} />
              등록된 Workflow·Agent·Skill·Tool을 참고 자료로 검색
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-semibold">환영 메시지</span>
              <textarea className={`${inputClass} min-h-24 h-auto w-full py-2`} maxLength={1000}
                value={chatSettings.welcomeMessage}
                onChange={(event) => setChatSettings({ ...chatSettings, welcomeMessage: event.target.value })} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-semibold">챗봇 지침</span>
              <textarea className={`${inputClass} min-h-80 h-auto w-full py-3 font-mono text-xs leading-6`}
                maxLength={16000}
                value={chatSettings.systemInstructions}
                onChange={(event) => setChatSettings({ ...chatSettings, systemInstructions: event.target.value })}
                placeholder="포털 개념, 사용 방법, 답변 형식과 제한 사항을 입력하세요." />
              <span className="text-xs text-muted">
                Workflow·Agent·Skill·Tool·Data 개념과 답변 원칙을 입력합니다. 최대 16,000자입니다.
              </span>
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-semibold">모델 우선순위</span>
              <select className={inputClass} value={chatSettings.modelPreference}
                onChange={(event) => setChatSettings({
                  ...chatSettings,
                  modelPreference: event.target.value as ChatSettings["modelPreference"],
                })}>
                <option value="auto">Claude 연결 시 Claude, 아니면 Azure</option>
                <option value="claude">Claude 필수</option>
                <option value="azure">Azure 고정</option>
              </select>
            </label>
            <div><Button tone="primary" disabled={chatSaving} onClick={() => void saveChatSettings()}>{chatSaving ? "저장 중..." : "챗봇 설정 저장"}</Button></div>
          </div>
        )}
      </Card>

      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-bold">LLM 호출 이력 <span className="text-sm font-normal text-muted">({llmRuns.length})</span></h2>
            <p className="mt-1 text-xs text-muted">모든 사용자의 입력과 실행 결과는 마스터만 조회할 수 있습니다.</p>
          </div>
          <Button disabled={runsLoading} onClick={() => void refreshLlmRuns()}>새로고침</Button>
        </div>
        {runsLoading ? <p className="py-8 text-center text-sm text-muted">호출 이력을 불러오는 중입니다.</p> : (
          <div className="grid gap-3">
            {llmRuns.map((run) => {
              const lastMessage = run.snapshot.request?.messages?.at(-1)?.content ?? "";
              return (
                <details key={run.id} className="rounded-lg border border-line p-4">
                  <summary className="cursor-pointer text-sm">
                    <span className="font-semibold">{run.actorProfile.name || run.actorId}</span>
                    <span className="ml-2 text-muted">{run.snapshot.model || "기본 모델"}</span>
                    <span className={`ml-2 text-xs ${run.snapshot.status === "failed" ? "text-red-700" : "text-emerald-700"}`}>
                      {run.snapshot.status === "failed" ? "실패" : "성공"}
                    </span>
                    <span className="ml-2 text-xs text-muted">{formatTime(run.createdAt)}</span>
                  </summary>
                  <div className="mt-3 grid gap-3 text-xs">
                    <div><span className="font-semibold">사용자</span> · {run.actorProfile.mail || run.actorId} · {run.actorProfile.department || "부서 정보 없음"}</div>
                    {lastMessage && <div><div className="mb-1 font-semibold">최종 입력</div><pre className="whitespace-pre-wrap rounded bg-slate-50 p-3">{lastMessage}</pre></div>}
                    {run.snapshot.request?.system && <div><div className="mb-1 font-semibold">System 지침</div><pre className="whitespace-pre-wrap rounded bg-slate-50 p-3">{run.snapshot.request.system}</pre></div>}
                    {run.snapshot.result?.content && <div><div className="mb-1 font-semibold">출력</div><pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3">{run.snapshot.result.content}</pre></div>}
                    {run.snapshot.error && <pre className="whitespace-pre-wrap rounded bg-red-50 p-3 text-red-700">{run.snapshot.error}</pre>}
                  </div>
                </details>
              );
            })}
            {!llmRuns.length && <p className="py-8 text-center text-sm text-muted">LLM 호출 이력이 없습니다.</p>}
          </div>
        )}
      </Card>
    </>
  );
}
