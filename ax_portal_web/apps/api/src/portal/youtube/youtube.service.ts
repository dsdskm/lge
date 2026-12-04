import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { DailyVideoFeed, DailyVideoItem, DailyVideoTopic } from "@workflow/shared";
import { DatabaseService } from "../../database/database.service.js";

type VideoFeedRow = {
  items: DailyVideoItem[];
  updated_at: Date | null;
  selection_version: number;
};

const technologyFeedVersion = 6;
const topicOrder: DailyVideoTopic[] = ["ai", "robotics", "humanoid"];
const technicalFormats = "demo|demonstration|keynote|talk|lecture|시연|강연|발표";
const excludedSearchTerms = "-shorts -드라마 -숏츠 -쇼츠 -drama -song -music -movie -comedy -funny -job -jobs -사연 -음원 -트로트 -면접 -취업 -채용";
const technologyQueries = [
  `"AI model"|"large language model"|"AI 기술" ${technicalFormats} ${excludedSearchTerms}`,
  `robotics|"로봇 기술" ${technicalFormats} ${excludedSearchTerms}`,
  `humanoid|"휴머노이드" ${technicalFormats} ${excludedSearchTerms}`,
];
const technologyPattern = /\b(?:ai|artificial intelligence|large language models?|machine learning|deep learning|computer vision|reinforcement learning|vlms?|vlas?|gpt(?:[-\s]?\d[\w.-]*)?|openai|deepmind|neural networks?|robots?|robotics|humanoids?)\b|인공지능|머신러닝|딥러닝|언어\s*모델|로봇|휴머노이드/i;
const llmPattern = /\bllms?\b/i;
const llmTechnologyPattern = /\b(?:inference|transformers?|tokenization|context engineering|language models?|neural|generative|fine[-\s]?tuning|optimizer)\b|추론|파인튜닝|트랜스포머/i;
const formatPattern = /\b(?:demos?|demonstrations?|keynotes?|talks?|lectures?|interviews?|presentations?|seminars?|tutorials?|workshops?|panels?)\b|시연|데모|강연|기조\s*연설|발표|인터뷰|토크|세미나|기술\s*(?:해설|설명)/i;
const entertainmentPattern = /드라마|사연|트로트|뮤직비디오|커버곡|코미디|AI\s*(?:음원|노래)|\b(?:drama|music video|song cover|music cover|movie trailer|comedy|funny|meme|prank|crypto|trading)\b/i;
const recruitmentPattern = /면접|취업|채용|\b(?:job interviews?|interview questions?|interview answers?|interview preparation|interview practice|interview tips|interview prep|interviewprep)\b/i;
const shortsPattern = /\bshorts\b|숏츠|쇼츠|youtube\.com\/shorts\//i;
const fictionPattern = /드라마|사연|\b(?:drama|soap opera|short film|ai movie)\b/i;
const humanoidPattern = /\bhumanoids?\b|휴머노이드|인간형\s*로봇/i;
const roboticsPattern = /\b(?:robots?|robotics|robotic)\b|로봇/i;

type VideoCandidate = Omit<DailyVideoItem, "topic" | "durationSeconds">;

type YouTubeItem = {
  id?: string | { videoId?: string };
  snippet?: {
    title?: string;
    description?: string;
    channelTitle?: string;
    publishedAt?: string;
    thumbnails?: Record<string, { url: string }>;
    tags?: string[];
  };
  contentDetails?: { duration?: string };
  status?: { embeddable?: boolean; privacyStatus?: string };
};

function durationInSeconds(value: string): number | null {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value);
  if (!match || !match.slice(1).some(Boolean)) return null;
  const seconds = Number(match[1] ?? 0) * 86400 +
    Number(match[2] ?? 0) * 3600 +
    Number(match[3] ?? 0) * 60 +
    Number(match[4] ?? 0);
  return Number.isFinite(seconds) ? seconds : null;
}

function classifyTopic(title: string, metadata: string): DailyVideoTopic | null {
  for (const text of [title, metadata]) {
    if (humanoidPattern.test(text)) return "humanoid";
    if (roboticsPattern.test(text)) return "robotics";
    if (
      technologyPattern.test(text) ||
      (llmPattern.test(text) && llmTechnologyPattern.test(text))
    ) return "ai";
  }
  return null;
}

@Injectable()
export class YouTubeService {
  private pendingFeed: Promise<DailyVideoFeed> | null = null;

  constructor(
    private readonly database: DatabaseService,
    private readonly config: ConfigService,
  ) {}

  getFeed(): Promise<DailyVideoFeed> {
    if (!this.pendingFeed) {
      this.pendingFeed = this.loadFeed().finally(() => {
        this.pendingFeed = null;
      });
    }
    return this.pendingFeed;
  }

  private async loadFeed(): Promise<DailyVideoFeed> {
    const client = await this.database.connect();
    try {
      await client.query("BEGIN");
      await client.query(`
        INSERT INTO daily_video_feeds (id) VALUES ('youtube')
        ON CONFLICT (id) DO NOTHING
      `);
      // Serialize refreshes across API instances, including the first update.
      const { rows } = await client.query<VideoFeedRow>(`
        SELECT items, updated_at, selection_version FROM daily_video_feeds
        WHERE id = 'youtube' FOR UPDATE
      `);
      const stored = rows[0];
      if (stored?.updated_at && stored.selection_version === technologyFeedVersion) {
        const age = Date.now() - stored.updated_at.getTime();
        if (age >= 0 && age < 60 * 60 * 1000) {
          await client.query("COMMIT");
          return {
            feed: "Daily Video",
            updatedAt: stored.updated_at.toISOString(),
            items: stored.items,
          };
        }
      }

      const items = await this.fetchVideos();
      const saved = await client.query<VideoFeedRow & { updated_at: Date }>(
        `UPDATE daily_video_feeds
         SET items = $1::jsonb, updated_at = clock_timestamp(), selection_version = $2
         WHERE id = 'youtube' RETURNING items, updated_at, selection_version`,
        [JSON.stringify(items), technologyFeedVersion],
      );
      const feed: DailyVideoFeed = {
        feed: "Daily Video",
        updatedAt: saved.rows[0].updated_at.toISOString(),
        items: saved.rows[0].items,
      };
      await client.query("COMMIT");
      return feed;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private async fetchVideos(): Promise<DailyVideoItem[]> {
    const apiKey = this.config.get<string>("YOUTUBE_API_KEY")?.trim();
    if (!apiKey) {
      throw new ServiceUnavailableException(
        "YouTube API 키가 설정되지 않았습니다. YOUTUBE_API_KEY를 확인하세요.",
      );
    }

    const searchGroups = await Promise.all(
      technologyQueries.map((query) => this.searchVideos(apiKey, query)),
    );
    const candidates = new Map(
      searchGroups.flat().map((item) => [item.videoId, item]),
    );
    const ids = [...candidates.keys()];
    const detailRequests: Promise<YouTubeItem[]>[] = [];
    for (let index = 0; index < ids.length; index += 50) {
      detailRequests.push(this.requestYouTube(apiKey, "videos", {
        part: "snippet,contentDetails,status",
        id: ids.slice(index, index + 50).join(","),
      }));
    }
    const details = new Map<string, YouTubeItem>();
    for (const item of (await Promise.all(detailRequests)).flat()) {
      if (typeof item.id === "string") details.set(item.id, item);
    }
    const groups: Record<DailyVideoTopic, DailyVideoItem[]> = {
      ai: [], robotics: [], humanoid: [],
    };
    for (const candidate of candidates.values()) {
      const detail = details.get(candidate.videoId);
      const title = detail?.snippet?.title ?? candidate.title;
      const description = detail?.snippet?.description ?? candidate.summary;
      const metadata = [
        title, description, candidate.source, ...(detail?.snippet?.tags ?? []),
      ].join(" ").normalize("NFKC");
      const durationSeconds = durationInSeconds(detail?.contentDetails?.duration ?? "");
      const topic = classifyTopic(title, metadata);
      if (
        !topic ||
        durationSeconds === null ||
        durationSeconds <= 180 ||
        detail?.status?.embeddable !== true ||
        detail.status.privacyStatus !== "public" ||
        shortsPattern.test(`${title} ${(detail?.snippet?.tags ?? []).join(" ")}`) ||
        /#shorts\b|#쇼츠|#숏츠/i.test(description) ||
        fictionPattern.test(metadata) ||
        entertainmentPattern.test(title) ||
        recruitmentPattern.test(title) ||
        !formatPattern.test(metadata)
      ) {
        continue;
      }
      groups[topic].push({ ...candidate, title, topic, durationSeconds });
    }
    const selected: DailyVideoItem[] = [];
    for (let index = 0; topicOrder.some((topic) => index < groups[topic].length); index += 1) {
      for (const topic of topicOrder) {
        const item = groups[topic][index];
        if (!item) continue;
        selected.push(item);
        if (selected.length === 20) return selected;
      }
    }
    return selected;
  }

  private async searchVideos(apiKey: string, query: string): Promise<VideoCandidate[]> {
    const items = await this.requestYouTube(apiKey, "search", {
      part: "snippet",
      q: query,
      type: "video",
      videoEmbeddable: "true",
      maxResults: "50",
      order: "relevance",
      publishedAfter: new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString(),
      safeSearch: "moderate",
    });

    return items.flatMap((item) => {
      const videoId = typeof item.id === "object" ? item.id?.videoId : undefined;
      const snippet = item.snippet;
      const imageUrl =
        snippet?.thumbnails?.high?.url ??
        snippet?.thumbnails?.medium?.url ??
        snippet?.thumbnails?.default?.url;
      if (
        !videoId ||
        !/^[A-Za-z0-9_-]{11}$/.test(videoId) ||
        !snippet?.title ||
        !imageUrl ||
        !snippet.publishedAt
      ) {
        return [];
      }
      if (
        shortsPattern.test(snippet.title) ||
        fictionPattern.test(snippet.title) ||
        entertainmentPattern.test(snippet.title) ||
        recruitmentPattern.test(snippet.title)
      ) {
        return [];
      }
      return [{
        id: videoId,
        videoId,
        type: "video",
        title: snippet.title,
        summary: snippet.description ?? "",
        source: snippet.channelTitle ?? "YouTube",
        publishedAt: snippet.publishedAt,
        imageUrl,
        imageAlt: snippet.title,
        linkUrl: `https://www.youtube.com/watch?v=${videoId}`,
        label: "YOUTUBE · VIDEO",
        accent: "#ff3b30",
      }];
    });
  }

  private async requestYouTube(
    apiKey: string,
    resource: "search" | "videos",
    parameters: Record<string, string>,
  ): Promise<YouTubeItem[]> {
    let response: Response;
    try {
      response = await fetch(
        `https://www.googleapis.com/youtube/v3/${resource}?${new URLSearchParams(parameters)}`,
        {
          headers: { "X-Goog-Api-Key": apiKey },
          signal: AbortSignal.timeout(10000),
          cache: "no-store",
        },
      );
    } catch {
      throw new BadGatewayException(
        "YouTube API에 연결할 수 없습니다. 네트워크 상태를 확인하세요.",
      );
    }
    if (!response.ok) {
      throw new BadGatewayException(
        `YouTube API 요청에 실패했습니다 (HTTP ${response.status}). API 활성화, 키, 쿼터를 확인하세요.`,
      );
    }
    let result: { items?: YouTubeItem[] };
    try {
      result = (await response.json()) as { items?: YouTubeItem[] };
    } catch {
      throw new BadGatewayException("YouTube API가 올바르지 않은 응답을 반환했습니다.");
    }
    if (!result || !Array.isArray(result.items)) {
      throw new BadGatewayException("YouTube API가 올바르지 않은 응답을 반환했습니다.");
    }
    return result.items;
  }
}
