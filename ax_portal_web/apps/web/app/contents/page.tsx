"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  ContentInput,
  ContentKind,
  ContentStatus,
  PortalContent,
} from "@workflow/shared";
import { Button, Card, Field } from "../../components/ui";
import { PageHeading } from "../../components/page-heading";
import { apiRequest } from "../../lib/api";
import { useContents } from "../../lib/hooks";

const inputClass =
  "h-9 w-full rounded-lg border border-line bg-white px-3 text-sm outline-none focus:border-primary";
const textareaClass =
  "min-h-32 w-full resize-y rounded-lg border border-line bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-primary";
const kindLabels: Record<ContentKind, string> = {
  article: "기사",
  post: "글",
  resource: "자료",
  video: "동영상",
};
const kinds = Object.keys(kindLabels) as ContentKind[];

const emptyForm = (): ContentInput => ({
  kind: "article",
  status: "draft",
  title: "",
  summary: "",
  body: "",
  url: "",
  author: "",
  category: "",
  visibility: "private",
});

function formatDate(value: string | null): string {
  if (!value) return "-";
  return new Intl.DateTimeFormat("ko-KR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function ContentsPage() {
  const { contents, loading, error, refresh } = useContents();
  const [form, setForm] = useState<ContentInput>(emptyForm);
  const [editing, setEditing] = useState<PortalContent | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [kindFilter, setKindFilter] = useState<ContentKind | "all">("all");
  const [statusFilter, setStatusFilter] = useState<ContentStatus | "all">("all");
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState("");

  const visibleContents = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return contents.filter((content) => {
      if (kindFilter !== "all" && content.kind !== kindFilter) return false;
      if (statusFilter !== "all" && content.status !== statusFilter) return false;
      if (!normalizedQuery) return true;
      return [content.title, content.summary, content.author, content.category]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(normalizedQuery));
    });
  }, [contents, kindFilter, query, statusFilter]);

  const resetForm = () => {
    setForm(emptyForm());
    setEditing(null);
    setModalOpen(false);
    setActionError("");
  };

  const openCreate = () => {
    setForm(emptyForm());
    setEditing(null);
    setActionError("");
    setModalOpen(true);
  };

  const startEditing = (content: PortalContent) => {
    setEditing(content);
    setForm({
      kind: content.kind,
      status: content.status,
      title: content.title,
      summary: content.summary,
      body: content.body,
      url: content.url ?? "",
      author: content.author,
      category: content.category ?? "",
      visibility: content.visibility,
    });
    setActionError("");
    setModalOpen(true);
  };

  useEffect(() => {
    if (!modalOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) resetForm();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [modalOpen, saving]);

  const saveContent = async (status = form.status) => {
    setActionError("");
    if (!form.title.trim()) {
      setActionError("제목을 입력하세요.");
      return;
    }
    if ((form.kind === "resource" || form.kind === "video") && !form.url?.trim()) {
      setActionError("자료와 동영상은 URL을 입력하세요.");
      return;
    }

    setSaving(true);
    try {
      await apiRequest<PortalContent>(
        editing ? `/api/contents/${editing.id}` : "/api/contents",
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify({
            ...form,
            status,
            url: form.url?.trim() ?? "",
            category: form.category?.trim() ?? "",
          }),
        },
      );
      resetForm();
      await refresh();
    } catch (reason) {
      setActionError(
        reason instanceof Error ? reason.message : "콘텐츠를 저장하지 못했습니다.",
      );
    } finally {
      setSaving(false);
    }
  };

  const setPublished = async (content: PortalContent) => {
    setActionError("");
    try {
      await apiRequest(`/api/contents/${content.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: content.status === "published" ? "draft" : "published",
        }),
      });
      await refresh();
    } catch (reason) {
      setActionError(
        reason instanceof Error ? reason.message : "게시 상태를 변경하지 못했습니다.",
      );
    }
  };

  const deleteContent = async (content: PortalContent) => {
    if (!window.confirm(`"${content.title}" 콘텐츠를 삭제할까요?`)) return;
    setActionError("");
    try {
      await apiRequest(`/api/contents/${content.id}`, { method: "DELETE" });
      if (editing?.id === content.id) resetForm();
      await refresh();
    } catch (reason) {
      setActionError(
        reason instanceof Error ? reason.message : "콘텐츠를 삭제하지 못했습니다.",
      );
    }
  };

  return (
    <>
      {(error || (actionError && !modalOpen)) && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionError || error}
        </div>
      )}
      <PageHeading
        title="Contents"
        description="기사, 글, 자료, 동영상을 작성하고 게시 상태를 관리합니다."
        action={
          <div className="flex gap-2">
            <Button onClick={() => void refresh()}>새로고침</Button>
            <Button tone="primary" onClick={openCreate}>+ 콘텐츠 작성</Button>
          </div>
        }
      />

      <Card className="mb-5 p-4">
        <div className="grid gap-3 md:grid-cols-[1fr_180px_180px]">
          <input
            className={inputClass}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="제목, 요약, 작성자, 분류 검색"
          />
          <select
            className={inputClass}
            value={kindFilter}
            onChange={(event) => setKindFilter(event.target.value as ContentKind | "all")}
          >
            <option value="all">모든 유형</option>
            {kinds.map((kind) => (
              <option key={kind} value={kind}>{kindLabels[kind]}</option>
            ))}
          </select>
          <select
            className={inputClass}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as ContentStatus | "all")}
          >
            <option value="all">모든 상태</option>
            <option value="published">게시됨</option>
            <option value="draft">임시저장</option>
          </select>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {loading ? (
          <Card className="col-span-full py-12 text-center text-sm text-muted">
            콘텐츠를 불러오는 중...
          </Card>
        ) : visibleContents.length === 0 ? (
          <Card className="col-span-full py-14 text-center text-sm text-muted">
            표시할 콘텐츠가 없습니다.
          </Card>
        ) : (
          visibleContents.map((content) => (
            <Card key={content.id} className="flex min-h-64 flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-md bg-[#f0eefc] px-2 py-1 text-[10px] font-bold text-primary">
                    {kindLabels[content.kind]}
                  </span>
                  {content.category && (
                    <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">
                      {content.category}
                    </span>
                  )}
                </div>
                <span
                  className={`rounded-full px-2 py-1 text-[10px] font-bold ${
                    content.status === "published"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {content.status === "published" ? "게시됨" : "임시저장"}
                </span>
              </div>
              <h2 className="mt-4 break-words text-base font-bold">{content.title}</h2>
              <p className="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-sm leading-6 text-muted">
                {content.summary || content.body || "요약 또는 본문이 없습니다."}
              </p>
              <div className="mt-3 text-[11px] text-slate-500">
                <span>
                  {content.visibility === "public" ? "공개" : "비공개"} ·{" "}
                  {content.createdById ?? "시스템"} ·{" "}
                </span>
                {content.author && <span>{content.author} · </span>}
                <span>
                  {content.status === "published"
                    ? `게시 ${formatDate(content.publishedAt)}`
                    : `수정 ${formatDate(content.updatedAt)}`}
                </span>
              </div>
              <div className="mt-auto flex flex-wrap gap-2 pt-5">
                {content.url && (
                  <a
                    className="inline-flex h-9 items-center rounded-lg border border-line px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    href={content.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {content.kind === "video" ? "동영상 열기" : "자료 열기"}
                  </a>
                )}
                <Button onClick={() => startEditing(content)}>수정</Button>
                <Button onClick={() => void setPublished(content)}>
                  {content.status === "published" ? "게시 취소" : "게시"}
                </Button>
                <Button tone="danger" onClick={() => void deleteContent(content)}>
                  삭제
                </Button>
              </div>
            </Card>
          ))
        )}
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) resetForm();
          }}
        >
          <section
            aria-labelledby="content-modal-title"
            aria-modal="true"
            className="max-h-[calc(100vh-2rem)] w-full max-w-3xl overflow-y-auto rounded-2xl border border-line bg-white shadow-2xl"
            role="dialog"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-6 py-4">
              <div>
                <h2 id="content-modal-title" className="font-bold">
                  {editing ? "콘텐츠 수정" : "새 콘텐츠 작성"}
                </h2>
                <p className="mt-1 text-xs text-muted">
                  작성 후 바로 게시하거나 임시저장할 수 있습니다.
                </p>
              </div>
              <button
                aria-label="닫기"
                className="grid h-9 w-9 place-items-center rounded-lg text-xl text-slate-500 hover:bg-slate-100"
                disabled={saving}
                onClick={resetForm}
                type="button"
              >
                ×
              </button>
            </div>

            <div className="p-6">
              {actionError && (
                <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {actionError}
                </div>
              )}
              <div className="grid gap-3 md:grid-cols-2">
                <Field label="유형">
                  <select
                    className={inputClass}
                    value={form.kind}
                    onChange={(event) =>
                      setForm({ ...form, kind: event.target.value as ContentKind })
                    }
                  >
                    {kinds.map((kind) => (
                      <option key={kind} value={kind}>{kindLabels[kind]}</option>
                    ))}
                  </select>
                </Field>
                <Field label="공개 범위">
                  <select
                    className={inputClass}
                    value={form.visibility ?? "private"}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        visibility: event.target.value as "public" | "private",
                      })
                    }
                  >
                    <option value="private">비공개 (나만)</option>
                    <option value="public">공개 (모든 사용자)</option>
                  </select>
                </Field>
                <Field label="분류 (선택)">
                  <input
                    className={inputClass}
                    maxLength={60}
                    value={form.category}
                    onChange={(event) => setForm({ ...form, category: event.target.value })}
                    placeholder="예: 공지, 기술, 보고서"
                  />
                </Field>
                <Field label="작성자 (선택)">
                  <input
                    className={inputClass}
                    maxLength={100}
                    value={form.author}
                    onChange={(event) => setForm({ ...form, author: event.target.value })}
                  />
                </Field>
                <Field label="링크 URL (자료/동영상은 필수)">
                  <input
                    className={inputClass}
                    type="url"
                    value={form.url}
                    onChange={(event) => setForm({ ...form, url: event.target.value })}
                    placeholder="https://..."
                  />
                </Field>
              </div>
              <div className="mt-3 grid gap-3">
                <Field label="제목">
                  <input
                    autoFocus
                    className={inputClass}
                    maxLength={200}
                    value={form.title}
                    onChange={(event) => setForm({ ...form, title: event.target.value })}
                    placeholder="콘텐츠 제목"
                  />
                </Field>
                <Field label="요약 (선택)">
                  <textarea
                    className={`${textareaClass} min-h-20`}
                    maxLength={1000}
                    value={form.summary}
                    onChange={(event) => setForm({ ...form, summary: event.target.value })}
                    placeholder="목록에 표시할 짧은 소개"
                  />
                </Field>
                <Field label="본문 (선택)">
                  <textarea
                    className={textareaClass}
                    maxLength={100000}
                    value={form.body}
                    onChange={(event) => setForm({ ...form, body: event.target.value })}
                    placeholder="콘텐츠 본문"
                  />
                </Field>
              </div>
            </div>

            <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-line bg-white px-6 py-4">
              <Button disabled={saving} onClick={resetForm}>취소</Button>
              <Button
                disabled={saving || !form.title.trim()}
                onClick={() => void saveContent("draft")}
              >
                임시저장
              </Button>
              <Button
                tone="primary"
                disabled={saving || !form.title.trim()}
                onClick={() => void saveContent("published")}
              >
                {saving ? "저장 중..." : editing ? "수정 후 게시" : "게시"}
              </Button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
