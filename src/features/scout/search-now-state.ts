import { FOCUS_TOO_LONG } from "@/features/scout/focus";
import type { ScoutRunStats } from "@/features/scout/run-stats";
import { ScoutRunError } from "@/features/scout/scout-run-error";
import type { DedupeStrategyId } from "@/features/scout/strategies";
import { formatCount, formatDateTime, formatUsd } from "@/features/usage/format";
import type { LastScoutRun, ScoutResult } from "@/lib/db/scout";
import { EmbeddingError } from "@/lib/embeddings/embedding-error";

// Search now (spec 004 slice 7): action results, the status line and the "last run" line. Pure and
// client-safe (types only from the server data layer).

export const SEARCH_MESSAGES = {
  alreadyRunning: "A search is already running for this brand.",
  noSources: "Add at least one source to search.",
  noCoins: "Not enough coins for a search.",
  notFound: "This brand doesn't exist anymore.",
  gteUnreachable:
    "The Supabase gte-small function isn't reachable. Run `supabase functions serve embed` or pick another duplicate check.",
  failed: "The search failed. Try again.",
  notConfigured: "Search isn't available: Supabase isn't configured.",
  cancelled: "The search was cancelled.",
  stillRunning: "Still running — check back in a minute.",
  focusTooLong: FOCUS_TOO_LONG,
} as const;

// Result of startScoutRunAction. `started` = queued on Trigger.dev (poll the job); `finished` = ran
// inline (local dev without Trigger.dev env).
export type StartScoutRunState =
  | { status: "started"; jobId: string }
  | { status: "finished"; jobId: string; run: LastScoutRun }
  | { status: "error"; message: string };

// Result of getScoutRunAction. run: null = the job row isn't there yet.
export type ScoutRunPollState = { status: "ok"; run: LastScoutRun | null } | { status: "error"; message: string };

// What the status line under Search now shows.
export type SearchNowView =
  | { status: "idle" }
  | { status: "running" }
  | { status: "found"; count: number }
  | { status: "none" }
  | { status: "timeout" }
  | { status: "error"; message: string };

// Short names for the last-run line ("Voyage dropped 7 of 38").
const DEDUPE_SHORT_LABELS: Record<DedupeStrategyId, string> = {
  basic: "Basic",
  voyage: "Voyage",
  supabase_gte: "gte-small",
};

const SHORT_ERROR_MAX = 120;

const plural = (count: number, one: string, many: string): string => `${formatCount(count)} ${count === 1 ? one : many}`;

// "Voyage dropped 7 of 38": items the duplicate check removed out of everything fetched.
export const formatDedupeSummary = (stats: ScoutRunStats): string => {
  const left = stats.afterEmbedding ?? stats.afterBasic;
  return `${DEDUPE_SHORT_LABELS[stats.strategy]} dropped ${formatCount(stats.fetched - left)} of ${formatCount(stats.fetched)}`;
};

const isGteUnreachable = (error: unknown): boolean =>
  error instanceof EmbeddingError && error.provider === "supabase_gte" && (error.kind === "http" || error.kind === "network");

// Thrown by the inline run → a message for the owner. Unknown errors stay generic (logged server-side).
export const searchErrorMessage = (error: unknown): string => {
  if (error instanceof ScoutRunError) {
    switch (error.code) {
      case "insufficient_coins":
        return SEARCH_MESSAGES.noCoins;
      case "no_sources":
        return SEARCH_MESSAGES.noSources;
      case "brand_not_found":
        return SEARCH_MESSAGES.notFound;
      case "job_mismatch":
        return SEARCH_MESSAGES.failed;
      default: {
        const unreachable: never = error.code;
        return unreachable;
      }
    }
  }
  if (isGteUnreachable(error)) return SEARCH_MESSAGES.gteUnreachable;
  return SEARCH_MESSAGES.failed;
};

// `jobs.error` as stored by runScoutJob (or the task) → short readable text.
export const describeRunError = (error: string | null): string => {
  const text = error?.trim() ?? "";
  if (text === "") return "The search failed.";
  if (text === "insufficient_coins" || text.startsWith("insufficient_coins")) return SEARCH_MESSAGES.noCoins;
  if (text === "no sources" || text.startsWith("no_sources")) return SEARCH_MESSAGES.noSources;
  if (text === "brand not found" || text.startsWith("brand_not_found")) return SEARCH_MESSAGES.notFound;
  if (text.startsWith("supabase_gte embeddings http") || text.startsWith("supabase_gte embeddings network")) {
    return SEARCH_MESSAGES.gteUnreachable;
  }
  return text.length > SHORT_ERROR_MAX ? `${text.slice(0, SHORT_ERROR_MAX - 1).trimEnd()}…` : text;
};

// Longest focus shown in the last-run line; the rest is cut at a word with "…".
export const FOCUS_SHOWN_MAX = 60;

// `Focus: "sleep and screens"`. Whitespace is collapsed, so a multi-line focus stays on one line.
export const formatFocus = (focus: string): string => {
  const text = focus.replace(/\s+/g, " ").trim();
  if (text.length <= FOCUS_SHOWN_MAX) return `Focus: "${text}"`;
  const cut = text.slice(0, FOCUS_SHOWN_MAX - 1);
  const space = cut.lastIndexOf(" ");
  const head = space >= FOCUS_SHOWN_MAX / 2 ? cut.slice(0, space) : cut;
  return `Focus: "${head.trimEnd()}…"`;
};

const runTime = (run: LastScoutRun): string => `${formatDateTime(run.createdAt)} UTC`;

// "Last run Dec 23, 09:00 UTC · 4 topics · $0.0003 · Voyage dropped 7 of 38 · 2 sources failed",
// then `Focus: "…"` when the run had one (006).
export const formatLastRun = (run: LastScoutRun | null): string => {
  if (!run) return "No searches yet.";
  switch (run.status) {
    case "queued":
    case "running":
      return `Search started ${runTime(run)}, still running.`;
    case "failed":
      return `Last run failed ${runTime(run)}: ${describeRunError(run.error)}`;
    case "cancelled":
      return `Last run cancelled ${runTime(run)}.`;
    case "succeeded": {
      const parts = [`Last run ${runTime(run)}`, plural(run.topicsFound, "topic", "topics"), formatUsd(run.costUsd)];
      if (run.stats) {
        parts.push(formatDedupeSummary(run.stats));
        const failed = run.stats.failedSources.length;
        if (failed > 0) parts.push(`${plural(failed, "source", "sources")} failed`);
        if (run.stats.focus) parts.push(formatFocus(run.stats.focus));
      }
      return parts.join(" · ");
    }
    default: {
      const unreachable: never = run.status;
      return unreachable;
    }
  }
};

// A polled or finished run → the status line. null run = not created yet → still running.
export const runToView = (run: LastScoutRun | null): SearchNowView => {
  if (!run) return { status: "running" };
  switch (run.status) {
    case "queued":
    case "running":
      return { status: "running" };
    case "succeeded":
      return run.topicsFound > 0 ? { status: "found", count: run.topicsFound } : { status: "none" };
    case "failed":
      return { status: "error", message: describeRunError(run.error) };
    case "cancelled":
      return { status: "error", message: SEARCH_MESSAGES.cancelled };
    default: {
      const unreachable: never = run.status;
      return unreachable;
    }
  }
};

// Status line text for the found / none states.
export const formatFound = (count: number): string =>
  `Found ${plural(count, "new topic", "new topics")}.`;

// getLastScoutRun → the Search now block's last-run state. The page already handles a missing brand
// and missing Supabase env, so those read as "no run".
export const toLastRunState = (result: ScoutResult<{ run: LastScoutRun | null }>): ScoutRunPollState => {
  switch (result.status) {
    case "ok":
      return { status: "ok", run: result.run };
    case "not_found":
    case "not_configured":
      return { status: "ok", run: null };
    case "error":
      return { status: "error", message: result.message };
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
};
