"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { CommentTargetType, ResourceComment } from "@workflow/shared";
import { apiRequest } from "../lib/api";
import { usePortalSession } from "./portal-context";
import { Button } from "./ui";

type Mode = { kind: "reply" | "edit"; comment: ResourceComment } | null;

function threadRows(comments: ResourceComment[]) {
  const children = new Map<string | null, ResourceComment[]>();
  for (const comment of comments) {
    const siblings = children.get(comment.parentId) ?? [];
    siblings.push(comment);
    children.set(comment.parentId, siblings);
  }
  const stack = (children.get(null) ?? []).toReversed().map((comment) => ({ comment, depth: 0 }));
  const rows: Array<{ comment: ResourceComment; depth: number }> = [];
  while (stack.length) {
    const row = stack.pop()!;
    rows.push(row);
    for (const child of (children.get(row.comment.id) ?? []).toReversed()) {
      stack.push({ comment: child, depth: row.depth + 1 });
    }
  }
  return rows;
}

export function ResourceComments({ targetType, targetId, initialOpen = false }: {
  targetType: CommentTargetType; targetId: string; initialOpen?: boolean;
}) {
  const { setClawBalance } = usePortalSession();
  const panelId = useId();
  const [open, setOpen] = useState(initialOpen);
  const [comments, setComments] = useState<ResourceComment[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [body, setBody] = useState("");
  const [mode, setMode] = useState<Mode>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const request = useRef<{ fingerprint: string; id: string } | null>(null);
  const endpoint = `/api/comments/${targetType}/${encodeURIComponent(targetId)}`;

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError("");
    void apiRequest<ResourceComment[]>(endpoint)
      .then((value) => { if (active) setComments(value); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "댓글을 불러오지 못했습니다."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, endpoint, revision]);

  const reset = () => { setBody(""); setMode(null); request.current = null; };
  const choose = (next: Mode) => {
    setMode(next);
    setBody(next?.kind === "edit" ? next.comment.body : "");
    request.current = null;
    textarea.current?.focus();
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || loading || !body.trim()) return;
    setBusy(true);
    setError("");
    try {
      if (mode?.kind === "edit") {
        const updated = await apiRequest<ResourceComment>(`${endpoint}/${mode.comment.id}`, {
          method: "PATCH", body: JSON.stringify({ body: body.trim() }),
        });
        setComments((current) => current!.map((comment) => comment.id === updated.id ? updated : comment));
      } else {
        const input = { body: body.trim(), ...(mode ? { parentId: mode.comment.id } : {}) };
        const fingerprint = JSON.stringify(input);
        if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, id: crypto.randomUUID() };
        const result = await apiRequest<{ comment: ResourceComment; clawBalance: number }>(endpoint, {
          method: "POST", body: JSON.stringify({ ...input, requestId: request.current.id }),
        });
        setComments((current) => current!.some((comment) => comment.id === result.comment.id) ? current : [...current!, result.comment]);
        setClawBalance(result.clawBalance);
      }
      reset();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "댓글을 저장하지 못했습니다.");
    } finally { setBusy(false); }
  };
  const remove = async (comment: ResourceComment) => {
    if (!window.confirm("댓글을 삭제할까요? 답글과 적립된 클로는 유지됩니다.")) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`${endpoint}/${comment.id}`, { method: "DELETE" });
      setComments((current) => current!.map((item) => item.id === comment.id
        ? { ...item, body: "", deletedAt: new Date().toISOString(), canEdit: false, canDelete: false } : item));
      if (mode?.comment.id === comment.id) reset();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "댓글을 삭제하지 못했습니다.");
    } finally { setBusy(false); }
  };

  return (
    <section className="mt-5 border-t border-line pt-4" aria-label="댓글">
      <div className="flex items-center justify-between gap-2">
        <Button type="button" aria-expanded={open} aria-controls={panelId} disabled={busy} onClick={() => setOpen(!open)}>
          댓글{comments ? ` (${comments.filter((comment) => !comment.deletedAt).length})` : ""} {open ? "접기" : "보기"}
        </Button>
        {open && <Button type="button" disabled={busy || loading} onClick={() => setRevision((value) => value + 1)}>새로고침</Button>}
      </div>
      {open && <div id={panelId} className="mt-4">
        {error && <p className="mb-3 text-sm text-red-700" role="alert">{error}</p>}
        {loading ? <p className="text-sm text-muted">댓글을 불러오는 중...</p> : comments && <>
          {comments.length === 0 && <p className="py-3 text-sm text-muted">첫 댓글을 남겨보세요.</p>}
          <div className="space-y-3">
            {threadRows(comments).map(({ comment, depth }) => (
              <article key={comment.id} className="min-w-0 rounded-lg bg-slate-50 p-3" style={{ marginLeft: Math.min(depth, 3) * 16 }}>
                {comment.deletedAt ? <p className="text-xs text-muted">삭제된 댓글입니다.</p> : <>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {depth > 0 && <span className="font-semibold text-primary">답글</span>}
                    <strong>{comment.authorName}</strong>
                    <time className="text-muted" dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleString("ko-KR")}</time>
                    {comment.updatedAt !== comment.createdAt && <span className="text-muted">(수정됨)</span>}
                  </div>
                  <p className="my-2 whitespace-pre-wrap break-words text-sm leading-6">{comment.body}</p>
                  <div className="flex gap-3 text-xs text-primary">
                    <button type="button" disabled={busy} onClick={() => choose({ kind: "reply", comment })}>답글</button>
                    {comment.canEdit && <button type="button" disabled={busy} onClick={() => choose({ kind: "edit", comment })}>수정</button>}
                    {comment.canDelete && <button type="button" disabled={busy} onClick={() => void remove(comment)}>삭제</button>}
                  </div>
                </>}
              </article>
            ))}
          </div>
          <form onSubmit={(event) => void submit(event)} className="mt-4 grid gap-2">
            {mode && <div className="flex items-center justify-between text-xs text-muted">
              <span>{mode.kind === "edit" ? "내 댓글 수정" : `${mode.comment.authorName}님에게 답글`}</span>
              <button type="button" disabled={busy} onClick={reset}>취소</button>
            </div>}
            <label className="grid gap-2 text-sm font-semibold">
              {mode?.kind === "edit" ? "댓글 수정" : mode ? "답글 내용" : "댓글 내용"}
              <textarea ref={textarea} className="min-h-24 w-full resize-y rounded-lg border border-line p-3 text-sm font-normal outline-none focus:border-primary"
                maxLength={10000} required value={body} disabled={busy} onChange={(event) => setBody(event.target.value)} />
            </label>
            <div className="flex items-center gap-3">
              <Button type="submit" tone="primary" disabled={busy || !body.trim()}>{busy ? "처리 중..." : mode?.kind === "edit" ? "수정 저장" : mode ? "답글 등록" : "댓글 등록"}</Button>
              <span className="text-xs text-muted">{mode?.kind === "edit" ? "수정 시 추가 적립 없음" : "작성 시 1클로 적립"}</span>
            </div>
          </form>
        </>}
      </div>}
    </section>
  );
}
