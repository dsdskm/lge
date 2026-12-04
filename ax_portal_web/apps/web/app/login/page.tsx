"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { AuthUser, DailyVideoFeed, DailyVideoItem, DailyVideoTopic } from "@workflow/shared";
import { apiRequest } from "../../lib/api";
import { useCreationHeaders } from "../../lib/hooks";
import { RobotLogin } from "./robot-login";
import styles from "./login.module.css";

const topicLabels: Record<DailyVideoTopic, string> = {
  ai: "AI",
  robotics: "로봇",
  humanoid: "휴머노이드",
};
const topicStyles: Record<DailyVideoTopic, string> = {
  ai: "border-sky-300/30 bg-sky-400/15 text-sky-100",
  robotics: "border-emerald-300/30 bg-emerald-400/15 text-emerald-100",
  humanoid: "border-violet-300/30 bg-violet-400/15 text-violet-100",
};

function formatPublishedAt(value: string): string {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
  }).format(new Date(value));
}

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = String(seconds % 60).padStart(2, "0");
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${remainder}`
    : `${minutes}:${remainder}`;
}

function VideoCard({ item }: { item: DailyVideoItem }) {
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareError, setShareError] = useState("");

  const share = async () => {
    setSharing(true);
    setCopied(false);
    setShareError("");
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: item.title, url: item.linkUrl });
      } else {
        if (!navigator.clipboard) {
          throw new Error("링크 복사를 지원하지 않는 환경입니다. 영상 제목을 눌러 YouTube에서 공유해 주세요.");
        }
        await navigator.clipboard.writeText(item.linkUrl);
        setCopied(true);
      }
    } catch (reason: unknown) {
      if (!(reason instanceof DOMException && reason.name === "AbortError")) {
        setShareError(
          `영상을 공유하지 못했습니다. ${reason instanceof Error ? reason.message : "잠시 후 다시 시도해 주세요."}`,
        );
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <article className={styles.videoCard}>
      <div className={styles.videoMedia}>
        <iframe
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          loading="lazy"
          src={`https://www.youtube-nocookie.com/embed/${item.videoId}?autoplay=1&mute=1&loop=1&playlist=${item.videoId}&controls=1&playsinline=1`}
          title={item.title}
        />
      </div>
      <div className={styles.videoDetails}>
        <div className={styles.videoMeta}>
          <span className={`${styles.topicBadge} ${topicStyles[item.topic]}`}>
            {topicLabels[item.topic]}
          </span>
          <div className={styles.videoActions}>
            <span className={styles.duration} aria-label={`재생 시간 ${formatDuration(item.durationSeconds)}`}>
              {formatDuration(item.durationSeconds)}
            </span>
            <button
              aria-label={`${item.title} 공유`}
              className={styles.shareButton}
              disabled={sharing}
              onClick={share}
              type="button"
            >
              <span aria-hidden="true">↗</span>
              {copied ? "복사됨" : sharing ? "공유 중" : "공유"}
            </button>
          </div>
        </div>
        <span className="sr-only" role="status">{copied ? "영상 링크를 복사했습니다." : ""}</span>
        {shareError && <p className={styles.shareError} role="alert">{shareError}</p>}
        <h2 className={styles.videoTitle}>
          <a href={item.linkUrl} rel="noopener noreferrer" target="_blank">
            {item.title}
          </a>
        </h2>
        <div className={styles.videoSource}>
          <span title={item.source}>{item.source}</span>
          <time dateTime={item.publishedAt}>{formatPublishedAt(item.publishedAt)}</time>
        </div>
      </div>
    </article>
  );
}

function VideoRail({
  items,
  side,
  loading,
  columnCount,
}: {
  items: DailyVideoItem[];
  side: "left" | "right";
  loading: boolean;
  columnCount: 1 | 2;
}) {
  return (
    <section
      aria-label={`Daily Video · ${side === "left" ? "왼쪽" : "오른쪽"} 영상`}
      className={`${styles.videoRail} ${side === "left" ? styles.leftRail : styles.rightRail}`}
      style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: columnCount }, (_, columnIndex) => (
        <div
          aria-label={`Daily Video · ${side === "left" ? "왼쪽" : "오른쪽"} 영상 ${columnIndex + 1}열`}
          className={styles.videoColumn}
          key={columnIndex}
          role="region"
          tabIndex={0}
        >
          {items.filter((_, index) => index % columnCount === columnIndex).map((item) => (
            <VideoCard item={item} key={item.id} />
          ))}
          {loading && (
            <div className={styles.videoLoading}>오늘의 영상을 불러오는 중입니다.</div>
          )}
        </div>
      ))}
    </section>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [debug, setDebug] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [feed, setFeed] = useState<DailyVideoFeed | null>(null);
  const [feedError, setFeedError] = useState("");
  const [columnsPerSide, setColumnsPerSide] = useState<1 | 2>(1);
  const displayItems = feed?.items ?? [];

  useEffect(() => {
    const query = window.matchMedia("(min-width: 1500px)");
    const updateColumns = () => setColumnsPerSide(query.matches ? 2 : 1);
    updateColumns();
    query.addEventListener("change", updateColumns);
    return () => query.removeEventListener("change", updateColumns);
  }, []);

  useEffect(() => {
    setDebug(new URLSearchParams(window.location.search).get("debug")?.toLowerCase() === "true");
    fetch("/api/youtube/videos", { cache: "no-store" })
      .then(async (response) => {
        const value = (await response.json()) as DailyVideoFeed & { message?: string };
        if (!response.ok) {
          throw new Error(value.message ?? `HTTP ${response.status}`);
        }
        return value;
      })
      .then((value) => {
        if (!Array.isArray(value.items)) {
          throw new Error("YouTube 검색 결과 형식이 올바르지 않습니다.");
        }
        setFeed(value);
      })
      .catch((reason: unknown) => {
        setFeedError(
          reason instanceof Error ? reason.message : "YouTube 영상을 불러오지 못했습니다.",
        );
      });
  }, []);

  const creationHeaders = useCreationHeaders();
  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const body = JSON.stringify(
          debug ? { username: "test", password: "test" } : { username, password },
        );
      await apiRequest<{ user: AuthUser }>("/api/auth/login", {
        method: "POST",
        headers: creationHeaders(body),
        body,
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
    <main className={styles.page}>
      <header className={styles.header}>
        <strong className={styles.brand}>HS Robotics Labs</strong>
        <p className={styles.updatedAt}>
          <span aria-hidden="true">●</span>
          마지막 업데이트: {feed
            ? <time dateTime={feed.updatedAt}>{new Intl.DateTimeFormat("ko-KR", {
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(feed.updatedAt))}</time>
            : feedError ? "확인 불가" : "확인 중..."}
        </p>
      </header>

      {feedError && (
        <p className={styles.feedNotice} role="status">
          YouTube 영상 피드를 불러오지 못했습니다. {feedError}
        </p>
      )}
      {feed && displayItems.length === 0 && (
        <p className={styles.feedNotice} role="status">표시할 YouTube 영상이 없습니다.</p>
      )}

      <div className={styles.experience}>
        <RobotLogin
          debug={debug}
          error={error}
          onPasswordChange={setPassword}
          onSubmit={login}
          onUsernameChange={setUsername}
          password={password}
          submitting={submitting}
          username={username}
        />
        <VideoRail
          columnCount={columnsPerSide}
          items={displayItems.filter((_, index) => index % 2 === 0)}
          loading={!feed && !feedError}
          side="left"
        />
        <VideoRail
          columnCount={columnsPerSide}
          items={displayItems.filter((_, index) => index % 2 === 1)}
          loading={!feed && !feedError}
          side="right"
        />
      </div>
    </main>
  );
}
