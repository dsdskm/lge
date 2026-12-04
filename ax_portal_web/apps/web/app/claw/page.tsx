"use client";

import { useEffect, useState } from "react";
import type { ClawActivity, ClawHistory } from "@workflow/shared";
import { PageHeading } from "../../components/page-heading";
import { usePortalSession } from "../../components/portal-context";
import { Button, Card, Pagination } from "../../components/ui";
import { apiRequest } from "../../lib/api";

const activityLabels: Record<ClawActivity, string> = {
  login: "로그인", workflow: "Workflow 등록", agent: "Agent 등록", skill: "Skill 등록",
  tool: "Tool 등록", data: "Data 등록", post: "자유 게시글 작성", comment: "댓글·답글 작성",
};

export default function ClawPage() {
  const { setClawBalance } = usePortalSession();
  const [data, setData] = useState<ClawHistory | null>(null);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    void apiRequest<ClawHistory>(`/api/claw?page=${page}`)
      .then((value) => { if (active) { setData(value); setClawBalance(value.balance); } })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "클로 내역을 불러오지 못했습니다."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, revision, setClawBalance]);
  return <>
    <PageHeading title="내 클로" description="활동으로 쌓인 클로와 적립 내역을 확인하세요." />
    <Card className="mb-5 p-5">
      <p className="text-sm text-muted">보유 클로</p>
      <p className="mt-2 text-3xl font-bold text-primary">{data ? `${data.balance.toLocaleString("ko-KR")} 클로` : "불러오는 중..."}</p>
      <p className="mt-4 text-xs leading-6 text-muted">
        로그인마다 +1 · Workflow / Agent / Skill / Tool / Data 등록 +5 · 자유 게시글 +5 · 댓글·답글 +1<br />
        일일 한도는 없으며, 수정 시 추가 적립되지 않습니다. 자료나 댓글을 삭제해도 적립된 클로는 유지됩니다.
      </p>
    </Card>
    {error && <div role="alert" className="mb-4 flex items-center gap-3 text-sm text-red-700">{error}
      <Button onClick={() => setRevision((value) => value + 1)}>다시 시도</Button>
    </div>}
    <Card>
      <h2 className="border-b border-line p-5 font-bold">적립 내역</h2>
      {loading ? <p className="p-6 text-sm text-muted">적립 내역을 불러오는 중...</p> : !error && data && (
        data.items.length ? data.items.map((entry) => <div key={entry.eventKey} className="flex items-center justify-between gap-3 border-b border-line p-5 last:border-0">
          <div><p className="text-sm font-semibold">{activityLabels[entry.activity]}</p>
            <time className="text-xs text-muted" dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString("ko-KR")}</time></div>
          <span className="text-sm font-bold text-primary">+{entry.amount} 클로</span>
        </div>) : <p className="p-6 text-sm text-muted">아직 적립 내역이 없습니다.</p>)}
    </Card>
    {data && !error && <Pagination page={page} pageSize={data.pageSize} total={data.total} onChange={setPage} disabled={loading} />}
  </>;
}
