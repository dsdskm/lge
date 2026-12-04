"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import type { BoardPost } from "@workflow/shared";
import { BoardEditor } from "../../../components/board-editor";
import { BoardMedia } from "../../../components/board-media";
import { PageHeading } from "../../../components/page-heading";
import { ResourceComments } from "../../../components/resource-comments";
import { Button, Card } from "../../../components/ui";
import { apiRequest } from "../../../lib/api";

export default function BoardPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [post, setPost] = useState<BoardPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(""); setEditing(false);
    void apiRequest<BoardPost>(`/api/board/posts/${encodeURIComponent(id)}`)
      .then((value) => { if (active) setPost(value); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "게시글을 불러오지 못했습니다."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, revision]);
  const remove = async () => {
    if (!window.confirm("게시글을 삭제할까요? 적립된 클로는 유지됩니다.")) return;
    setDeleting(true); setActionError("");
    try {
      await apiRequest(`/api/board/posts/${id}`, { method: "DELETE" });
      router.push("/board");
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : "게시글을 삭제하지 못했습니다.");
    } finally { setDeleting(false); }
  };
  return <>
    <PageHeading title="자유 게시판" description="이야기와 경험을 함께 나누는 공간입니다."
      action={<Link href="/board" className="text-sm font-semibold text-primary">목록으로</Link>} />
    {loading ? <p className="text-sm text-muted">게시글을 불러오는 중...</p> : error ? <div role="alert" className="text-sm text-red-700">
      {error} <Button onClick={() => setRevision((value) => value + 1)}>다시 시도</Button>
    </div> : post && (editing ? <BoardEditor post={post} onSaved={(value) => { setPost(value); setEditing(false); }} onCancel={() => setEditing(false)} />
      : <Card className="p-5">
        {actionError && <p role="alert" className="mb-4 text-sm text-red-700">{actionError}</p>}
        <span className="text-xs font-semibold text-muted">{post.visibility === "private" ? "비공개 · 나만 보기" : "공개"}</span>
        <h1 className="mt-2 break-words text-xl font-bold">{post.title}</h1>
        {post.tags.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{post.tags.map((tag) =>
          <Link key={tag} href={`/board?tag=${encodeURIComponent(tag)}`} className="rounded-full bg-[#f0eefc] px-2 py-1 text-xs text-primary">#{tag}</Link>)}</div>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
          <p>{post.authorName} · <time dateTime={post.createdAt}>{new Date(post.createdAt).toLocaleString("ko-KR")}</time>
            {post.updatedAt !== post.createdAt && ` · 수정 ${new Date(post.updatedAt).toLocaleString("ko-KR")}`}</p>
          <div className="flex gap-2">
            {post.canEdit && <Button disabled={deleting} onClick={() => setEditing(true)}>수정</Button>}
            {post.canDelete && <Button tone="danger" disabled={deleting} onClick={() => void remove()}>삭제</Button>}
          </div>
        </div>
        <p className="my-7 whitespace-pre-wrap break-words text-sm leading-7">{post.body}</p>
        <BoardMedia attachments={post.attachments} />
        <ResourceComments key={post.id} targetType="post" targetId={post.id} initialOpen />
      </Card>)}
  </>;
}
