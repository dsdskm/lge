"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { BoardAttachment, BoardPost, ResourceVisibility } from "@workflow/shared";
import { apiRequest } from "../lib/api";
import { usePortalSession } from "./portal-context";
import { Button, Card, Field } from "./ui";
import { BoardMedia } from "./board-media";

export function BoardEditor({ post, onSaved, onCancel }: {
  post?: BoardPost; onSaved?: (post: BoardPost) => void; onCancel?: () => void;
}) {
  const router = useRouter();
  const { setClawBalance } = usePortalSession();
  const [title, setTitle] = useState(post?.title ?? "");
  const [body, setBody] = useState(post?.body ?? "");
  const [visibility, setVisibility] = useState<ResourceVisibility>(post?.visibility ?? "public");
  const [tagText, setTagText] = useState(post?.tags.join(", ") ?? "");
  const [attachments, setAttachments] = useState<BoardAttachment[]>(post?.attachments ?? []);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<{ fingerprint: string; id: string } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || uploading || !title.trim() || (!body.trim() && !attachments.length)) return;
    setSaving(true);
    setError("");
    const input = {
      title: title.trim(), body: body.trim(), visibility,
      tags: [...new Set(tagText.split(/[,\s#]+/).filter(Boolean).map((tag) => tag.toLowerCase()))],
      attachmentIds: attachments.map((attachment) => attachment.id),
    };
    try {
      if (post) {
        const updated = await apiRequest<BoardPost>(`/api/board/posts/${post.id}`, { method: "PATCH", body: JSON.stringify(input) });
        onSaved?.(updated);
      } else {
        const fingerprint = JSON.stringify(input);
        if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, id: crypto.randomUUID() };
        const created = await apiRequest<{ post: BoardPost; clawBalance: number }>("/api/board/posts", {
          method: "POST", body: JSON.stringify({ ...input, requestId: request.current.id }),
        });
        setClawBalance(created.clawBalance);
        router.push(`/board/${created.post.id}`);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "게시글을 저장하지 못했습니다.");
    } finally { setSaving(false); }
  };

  const upload = async (files: File[]) => {
    if (!files.length) return;
    setError("");
    if (attachments.length + files.length > 10) { setError("첨부파일은 게시글당 최대 10개입니다."); return; }
    if (files.some((file) => file.size > (file.type.startsWith("image/") ? 10 : 100) * 1024 * 1024)) {
      setError("이미지는 10MB, 영상은 100MB 이하여야 합니다."); return;
    }
    setUploading(true);
    try {
      for (const file of files) {
        const form = new FormData();
        form.set("file", file);
        const attachment = await apiRequest<BoardAttachment>("/api/board/uploads", { method: "POST", body: form });
        setAttachments((current) => [...current, attachment]);
      }
    } catch (reason) {
      setError(`파일 업로드를 완료하지 못했습니다. 이미 업로드된 파일은 아래에 유지됩니다. ${reason instanceof Error ? reason.message : ""}`);
    } finally { setUploading(false); }
  };

  return (
    <Card className="p-5">
      {error && <p className="mb-4 text-sm text-red-700" role="alert">{error}</p>}
      <form onSubmit={(event) => void submit(event)}>
        <fieldset disabled={saving || uploading} className="grid gap-4">
          <Field label="제목">
            <input className="h-10 rounded-lg border border-line px-3 text-sm outline-none focus:border-primary"
              maxLength={200} required value={title} onChange={(event) => setTitle(event.target.value)} />
          </Field>
          <Field label="내용">
            <textarea className="min-h-72 resize-y rounded-lg border border-line p-3 text-sm font-normal leading-7 outline-none focus:border-primary"
              maxLength={50000} required={!attachments.length} value={body} onChange={(event) => setBody(event.target.value)} />
          </Field>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label="공개 범위">
              <select value={visibility} className="h-10 rounded-lg border border-line px-3 text-sm"
                onChange={(event) => setVisibility(event.target.value === "private" ? "private" : "public")}>
                <option value="public">공개 (로그인한 모든 사용자)</option>
                <option value="private">비공개 (나만 · 마스터도 열람 불가)</option>
              </select>
            </Field>
            <Field label="태그">
              <input value={tagText} maxLength={400} placeholder="ai, 로봇, 휴머노이드"
                className="h-10 rounded-lg border border-line px-3 text-sm" onChange={(event) => setTagText(event.target.value)} />
              <span className="text-xs font-normal text-muted">쉼표로 구분 · 최대 10개, 각 30자 · 한글·영문·숫자·_·-</span>
            </Field>
          </div>
          <Field label="이미지·영상 첨부">
            <input type="file" multiple accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm"
              onChange={(event) => { const files = Array.from(event.target.files ?? []); event.currentTarget.value = ""; void upload(files); }} />
            <span className="text-xs font-normal text-muted">JPG·PNG·GIF·WebP (10MB/개), MP4·WebM (100MB/개) · 최대 10개</span>
          </Field>
          {attachments.length > 0 && <div className="grid gap-3">
            {attachments.map((attachment) => <div key={attachment.id}>
              <BoardMedia attachments={[attachment]} />
              <Button type="button" tone="danger" className="mt-2" onClick={() => setAttachments((current) => current.filter((item) => item.id !== attachment.id))}>첨부 제거: {attachment.name}</Button>
            </div>)}
          </div>}
          <p className="text-xs text-muted">{uploading ? "파일 업로드 중..." : post ? "수정 시 추가 적립은 없습니다." : "게시글 등록 시 5클로가 적립됩니다."}
            {" "}미게시·제거 파일은 24시간 후 다음 업로드 시 정리됩니다.</p>
          <div className="flex gap-2">
            <Button type="submit" tone="primary" disabled={!title.trim() || (!body.trim() && !attachments.length)}>{saving ? "저장 중..." : post ? "수정 저장" : "게시글 등록"}</Button>
            <Button type="button" onClick={() => onCancel ? onCancel() : router.push("/board")}>취소</Button>
          </div>
        </fieldset>
      </form>
    </Card>
  );
}
