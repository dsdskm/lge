"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { BoardPostSummary, PageResult } from "@workflow/shared";
import { PageHeading } from "../../components/page-heading";
import { Button, Card, Pagination } from "../../components/ui";
import { apiRequest } from "../../lib/api";

export default function BoardPage() {
  return <Suspense fallback={<p className="text-sm text-muted">게시판을 불러오는 중...</p>}><BoardList /></Suspense>;
}

function BoardList() {
  const router = useRouter();
  const params = useSearchParams();
  const tag = params.get("tag") ?? "";
  const [data, setData] = useState<PageResult<BoardPostSummary> | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState("");
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void apiRequest<PageResult<BoardPostSummary>>(`/api/board/posts?page=${page}&search=${encodeURIComponent(search)}&tag=${encodeURIComponent(tag)}`)
      .then((value) => { if (active) setData(value); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "게시글을 불러오지 못했습니다."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, search, tag, revision]);

  return (
    <>
      <PageHeading title="자유 게시판" description="자유롭게 이야기하고 경험을 나눠보세요."
        action={<Link className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white" href="/board/new">글쓰기</Link>} />
      <form className="mb-4 flex gap-2" onSubmit={(event) => {
        event.preventDefault(); setSearch(draft.trim()); setPage(1); setRevision((value) => value + 1);
      }}>
        <input aria-label="게시글 검색" placeholder="제목 또는 내용 검색" maxLength={100} value={draft}
          className="h-9 min-w-0 flex-1 rounded-lg border border-line px-3 text-sm" onChange={(event) => setDraft(event.target.value)} />
        <Button type="submit">검색</Button>
      </form>
      {tag && <div className="mb-4 flex items-center gap-3 text-sm text-primary">
        <span>태그: #{tag}</span><Button onClick={() => { setPage(1); router.push("/board"); }}>필터 해제</Button>
      </div>}
      {error && <div className="mb-4 flex items-center gap-3 text-sm text-red-700" role="alert">{error}
        <Button onClick={() => setRevision((value) => value + 1)}>다시 시도</Button>
      </div>}
      <Card>
        {loading ? <p className="p-8 text-center text-sm text-muted">게시글을 불러오는 중...</p>
          : !error && data && (data.items.length ? data.items.map((post) => (
            <Link key={post.id} href={`/board/${post.id}`} className="block border-b border-line p-5 last:border-0 hover:bg-slate-50">
              <h2 className="break-words text-sm font-bold">{post.title}</h2>
              <p className="mt-2 text-xs text-primary">{post.visibility === "private" ? "비공개 · 나만 보기 · " : ""}{post.tags.map((value) => `#${value}`).join(" ")}</p>
              <p className="mt-2 text-xs text-muted">{post.authorName} · <time dateTime={post.createdAt}>{new Date(post.createdAt).toLocaleString("ko-KR")}</time></p>
            </Link>
          )) : <p className="p-10 text-center text-sm text-muted">{search ? "검색 결과가 없습니다." : "첫 게시글을 작성해보세요."}</p>)}
      </Card>
      {data && !error && <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} disabled={loading} />}
    </>
  );
}
