import type { BrandLanguage, SourceKind, Sources } from "@/features/brands/schemas";
import { getScoutSourcesMode } from "@/lib/env";
import type { ScoutSourcesMode } from "@/lib/env";
import type { FetchLike, FetchTextOptions } from "@/lib/sources/fetch-text";
import { fetchGoogleNews } from "@/lib/sources/fetch-google-news";
import { fetchRss } from "@/lib/sources/fetch-rss";
import { fetchSubreddit } from "@/lib/sources/fetch-subreddit";
import { createFixtureFetch } from "@/lib/sources/fixtures";
import { normalizeTitle, normalizeUrl } from "@/lib/sources/normalize";
import { SourceFetchError } from "@/lib/sources/source-fetch-error";
import type { SourceErrorCode } from "@/lib/sources/source-fetch-error";
import type { SourceItem } from "@/lib/sources/source-item";

// Step 1 of a scout run: every brand source in parallel, no LLM. Keeps items from the last 3 days
// (undated items too), at most 10 per source (newest first), drops repeats across sources by
// normalized URL and title, and reports each failed source instead of failing the run.
// Mode: `SCOUT_SOURCES=live` fetches for real; otherwise canned fixtures and `options.fetch` is unused.

export const SOURCE_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
export const ITEMS_PER_SOURCE_MAX = 10;

export type FetchAllSourcesOptions = {
  // The brand's languages; queries use the first one (English when empty).
  languages: readonly BrandLanguage[];
  now?: Date;
  fetch?: FetchLike;
  mode?: ScoutSourcesMode;
  timeoutMs?: number;
  maxBytes?: number;
};

export type SourceFailure = { kind: SourceKind; ref: string; code: SourceErrorCode; reason: string };
export type SourceStat = { kind: SourceKind; ref: string; count: number; ms: number };

export type FetchAllSourcesResult = {
  items: SourceItem[];
  failures: SourceFailure[];
  perSource: SourceStat[];
  ms: number;
  mode: ScoutSourcesMode;
};

type SourceJob = { kind: SourceKind; ref: string; run: () => Promise<SourceItem[]> };

const elapsed = (start: number): number => Math.round(performance.now() - start);

const toFailure = (job: SourceJob, error: unknown): SourceFailure =>
  error instanceof SourceFetchError
    ? { kind: job.kind, ref: job.ref, code: error.code, reason: error.message }
    : { kind: job.kind, ref: job.ref, code: "network", reason: error instanceof Error ? error.message : String(error) };

// Newest first, undated last; stable, so feed order breaks ties.
const byNewest = (a: SourceItem, b: SourceItem): number => {
  if (a.publishedAt && b.publishedAt) return b.publishedAt.getTime() - a.publishedAt.getTime();
  if (a.publishedAt) return -1;
  if (b.publishedAt) return 1;
  return 0;
};

export const selectRecent = (items: readonly SourceItem[], now: Date): SourceItem[] => {
  const cutoff = now.getTime() - SOURCE_WINDOW_MS;
  return items
    .filter((item) => item.publishedAt === null || item.publishedAt.getTime() >= cutoff)
    .sort(byNewest)
    .slice(0, ITEMS_PER_SOURCE_MAX);
};

// First occurrence wins, in source order.
export const dropDuplicateItems = (items: readonly SourceItem[]): SourceItem[] => {
  const urls = new Set<string>();
  const titles = new Set<string>();
  return items.filter((item) => {
    const url = normalizeUrl(item.url);
    const title = normalizeTitle(item.title);
    if (urls.has(url) || (title !== "" && titles.has(title))) return false;
    urls.add(url);
    if (title !== "") titles.add(title);
    return true;
  });
};

export const fetchAllSources = async (sources: Sources, options: FetchAllSourcesOptions): Promise<FetchAllSourcesResult> => {
  const started = performance.now();
  const now = options.now ?? new Date();
  const mode = options.mode ?? getScoutSourcesMode();
  const http: FetchTextOptions = {
    fetch: mode === "live" ? options.fetch : createFixtureFetch(now),
    timeoutMs: options.timeoutMs,
    maxBytes: options.maxBytes,
  };
  const language = options.languages[0] ?? "en";

  const jobs: SourceJob[] = [
    ...sources.rss.map((url): SourceJob => ({ kind: "rss", ref: url, run: () => fetchRss(url, http) })),
    ...sources.subreddits.map((name): SourceJob => ({ kind: "subreddits", ref: name, run: () => fetchSubreddit(name, http) })),
    ...sources.queries.map((query): SourceJob => ({ kind: "queries", ref: query, run: () => fetchGoogleNews(query, language, http) })),
  ];

  const timings: number[] = jobs.map(() => 0);
  const settled = await Promise.allSettled(
    jobs.map(async (job, index) => {
      const jobStart = performance.now();
      try {
        return await job.run();
      } finally {
        timings[index] = elapsed(jobStart);
      }
    }),
  );

  const failures: SourceFailure[] = [];
  const perSource: SourceStat[] = [];
  const kept: SourceItem[] = [];
  settled.forEach((result, index) => {
    const job = jobs[index];
    const ms = timings[index] ?? 0;
    if (!job) return;
    if (result.status === "rejected") {
      failures.push(toFailure(job, result.reason));
      perSource.push({ kind: job.kind, ref: job.ref, count: 0, ms });
      return;
    }
    const recent = selectRecent(result.value, now);
    kept.push(...recent);
    perSource.push({ kind: job.kind, ref: job.ref, count: recent.length, ms });
  });

  return { items: dropDuplicateItems(kept), failures, perSource, ms: elapsed(started), mode };
};
