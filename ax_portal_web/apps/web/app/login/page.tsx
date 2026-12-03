"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { AuthUser } from "@workflow/shared";
import { Button, Card } from "../../components/ui";
import { apiRequest } from "../../lib/api";

type BackgroundContent = {
  id: string;
  type: "news" | "video";
  title: string;
  summary: string;
  source: string;
  publishedAt: string;
  imageUrl: string;
  imageAlt: string;
  linkUrl: string;
  label: string;
  accent: string;
  videoUrl?: string;
};

type BackgroundFeed = {
  feed: string;
  updatedAt: string;
  items: BackgroundContent[];
};

function formatPublishedAt(value: string): string {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
  }).format(new Date(value));
}

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [feed, setFeed] = useState<BackgroundFeed | null>(null);
  const displayItems = feed?.items ?? [];

  useEffect(() => {
    const day = new Date().toISOString().slice(0, 10);
    fetch(`/sample_background_contents.json?date=${day}`, { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<BackgroundFeed>;
      })
      .then((value) => {
        if (!Array.isArray(value.items) || value.items.length === 0) return;
        setFeed(value);
      })
      .catch(() => undefined);
  }, []);

  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await apiRequest<{ user: AuthUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      router.replace("/");
      router.refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "로그인에 실패했습니다.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#111522]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,#2d3c65_0%,#161c2d_38%,#0d111c_100%)]" />

      <div className="relative mx-auto grid min-h-screen max-w-[1700px] lg:grid-cols-[minmax(0,1fr)_400px]">
        <section className="flex min-h-0 min-w-0 flex-col px-6 py-6 text-white sm:px-9 sm:py-8 lg:h-screen lg:px-8 lg:py-7">
          <div className="mb-5 flex shrink-0 items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/15 text-sm font-bold ring-1 ring-white/25 backdrop-blur">
              RL
            </div>
            <div>
              <div className="text-sm font-semibold">Robotics Lab</div>
              <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/60">
                Daily AX Briefing
              </div>
            </div>
          </div>

          <div className="mb-4 shrink-0">
            <h2 className="text-xl font-bold tracking-[-0.02em] sm:text-2xl">
              오늘 한눈에 보는 로보틱스 브리핑
            </h2>
            <p className="mt-1 text-xs text-white/55">
              {feed?.feed ?? "Robotics Lab Daily Briefing"} · 매일 갱신
            </p>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-1 content-start gap-3 overflow-y-auto pr-2 sm:grid-cols-2 lg:grid-cols-3 [scrollbar-gutter:stable]">
            {displayItems.map((item) => (
              <article
                className="group relative aspect-[4/3] min-h-64 overflow-hidden rounded-2xl border border-white/15 bg-slate-900/70 shadow-lg shadow-black/10"
                key={item.id}
              >
                {item.type === "video" && item.videoUrl ? (
                  <video
                    autoPlay
                    className="absolute inset-0 h-full w-full bg-black object-cover"
                    controls
                    loop
                    muted
                    playsInline
                    poster={item.imageUrl}
                    src={item.videoUrl}
                  />
                ) : (
                  <img
                    alt={item.imageAlt}
                    className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                    src={item.imageUrl}
                  />
                )}
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/95 via-black/45 to-black/5" />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 p-4 pb-12 sm:p-5 sm:pb-12">
                  <div className="mb-2 flex items-center gap-2">
                    <span
                      className="h-1.5 w-6 rounded-full"
                      style={{ backgroundColor: item.accent }}
                    />
                    <span className="text-[9px] font-bold uppercase tracking-[0.13em] text-white/70">
                      {item.label}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold leading-snug xl:text-base">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-[11px] leading-5 text-white/65 sm:text-xs">
                    {item.summary}
                  </p>
                  <div className="mt-3 text-[10px] text-white/50">
                    {item.source} · {formatPublishedAt(item.publishedAt)}
                  </div>
                </div>
              </article>
            ))}
            {!feed && (
              <div className="col-span-full grid min-h-52 place-items-center rounded-2xl border border-white/10 bg-white/5 text-sm text-white/50">
                오늘의 콘텐츠를 불러오는 중입니다.
              </div>
            )}
          </div>
        </section>

        <section className="flex min-h-screen items-center justify-center bg-white/80 px-8 py-12 backdrop-blur-xl sm:px-12 lg:sticky lg:top-0 lg:h-screen lg:min-h-0 lg:px-8">
          <Card className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white px-7 py-9 shadow-xl shadow-slate-900/10 sm:px-8">
            <div className="mb-8">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
                Welcome to AX Portal
              </p>
              <h1 className="mt-2 text-2xl font-bold text-ink">AD 로그인</h1>
              <p className="mt-2 text-sm leading-6 text-muted">
                LG전자 계정으로 로그인하여 포털을 사용합니다.
              </p>
            </div>

            <form className="grid gap-4" onSubmit={login}>
          {error && (
            <div
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700"
              role="alert"
            >
              {error}
            </div>
          )}
          <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
            <span>AD 아이디</span>
            <input
              autoComplete="username"
              autoFocus
              className="h-11 rounded-lg border border-line bg-white px-3 text-sm font-normal outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
              maxLength={255}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="사번 또는 LGE 아이디"
              required
              value={username}
            />
          </label>
          <label className="grid gap-1.5 text-xs font-semibold text-slate-600">
            <span>비밀번호</span>
            <input
              autoComplete="current-password"
              className="h-11 rounded-lg border border-line bg-white px-3 text-sm font-normal outline-none focus:border-primary focus:ring-2 focus:ring-primary/10"
              maxLength={1024}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="AD 비밀번호"
              required
              type="password"
              value={password}
            />
          </label>
          <Button
            className="mt-1 h-11 w-full"
            disabled={submitting || !username.trim() || !password}
            tone="primary"
            type="submit"
          >
            {submitting ? "로그인 중..." : "AD 로그인"}
          </Button>
          <p className="text-center text-[11px] leading-5 text-muted">
            사내망 또는 VPN 연결이 필요합니다.
            <br />
            아이디는 `사용자ID` 또는 `사용자ID@lge.com` 형식을 사용할 수 있습니다.
          </p>
            </form>
          </Card>
        </section>
      </div>
    </main>
  );
}
