"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiRequest } from "../lib/api";

type Message = { role: "assistant" | "user"; content: string };

export function PortalChat() {
  const [enabled, setEnabled] = useState(false);
  const [welcomeMessage, setWelcomeMessage] = useState(
    "안녕하세요. 현재 포털에 등록된 Workflow, Agent, Skill, Tool, Contents를 기준으로 안내해 드릴게요.",
  );
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void apiRequest<{ enabled: boolean; welcomeMessage: string }>("/api/portal-chat/settings")
      .then((settings) => {
        setEnabled(settings.enabled);
        setWelcomeMessage(settings.welcomeMessage);
        setMessages([{ role: "assistant", content: settings.welcomeMessage }]);
      })
      .catch(() => setEnabled(false));
  }, []);

  if (!enabled) return null;

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const question = input.trim();
    if (!question || sending) return;
    setMessages((current) => [...current, { role: "user", content: question }]);
    setInput("");
    setSending(true);
    try {
      const result = await apiRequest<{ content: string }>("/api/portal-chat", {
        method: "POST",
        body: JSON.stringify({ question }),
      });
      setMessages((current) => [...current, { role: "assistant", content: result.content }]);
    } catch (reason) {
      setMessages((current) => [...current, {
        role: "assistant",
        content: reason instanceof Error ? reason.message : "포털 답변을 불러오지 못했습니다.",
      }]);
    } finally {
      setSending(false);
      window.setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 0);
    }
  };

  return (
    <>
      {open && (
        <section className="fixed bottom-24 right-6 z-50 flex h-[560px] max-h-[75vh] w-[390px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl">
          <header className="flex items-center justify-between border-b border-line px-4 py-3">
            <div>
              <h2 className="text-sm font-bold">포털 안내 챗봇</h2>
              <p className="text-[11px] text-muted">포털 내부 정보만 사용 · 외부 검색 없음</p>
            </div>
            <button className="rounded-md px-2 py-1 text-sm text-muted hover:bg-slate-50" onClick={() => setOpen(false)} type="button" aria-label="챗봇 닫기">✕</button>
          </header>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50 p-4" aria-live="polite">
            {messages.map((message, index) => (
              <div key={`${message.role}-${index}`} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm leading-6 ${
                  message.role === "user" ? "rounded-br-md bg-primary text-white" : "rounded-bl-md border border-line bg-white"
                }`}>
                  {message.content}
                </div>
              </div>
            ))}
            {sending && <div className="text-xs text-muted">포털 정보를 확인하고 있습니다...</div>}
            <div ref={bottomRef} />
          </div>
          <form className="flex gap-2 border-t border-line bg-white p-3" onSubmit={send}>
            <input
              className="h-10 min-w-0 flex-1 rounded-lg border border-line px-3 text-sm outline-none focus:border-primary"
              value={input}
              disabled={sending}
              onChange={(event) => setInput(event.target.value)}
              placeholder="포털 사용법을 질문하세요."
              aria-label="포털 챗봇 질문"
            />
            <button className="rounded-lg bg-primary px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={sending || !input.trim()} type="submit">
              전송
            </button>
          </form>
        </section>
      )}
      <button
        className="fixed bottom-6 right-6 z-50 grid h-14 w-14 place-items-center rounded-full bg-primary text-2xl text-white shadow-xl transition-transform hover:scale-105"
        onClick={() => setOpen((current) => !current)}
        type="button"
        aria-label={open ? "포털 챗봇 닫기" : "포털 챗봇 열기"}
        aria-expanded={open}
      >
        {open ? "✕" : "?"}
      </button>
    </>
  );
}
