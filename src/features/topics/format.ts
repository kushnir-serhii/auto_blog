import type { InboxStatus, TopicSource } from "@/lib/db/topics-inbox";

// Topics inbox (006) URL state and labels. Pure: no server-only imports (types only from the data
// layer), so client components can use it. English locale, times in UTC.

export const TOPICS_PATH = "/topics";
export const TOPICS_DESCRIPTION = "What the scout found. Save the good ones, skip the rest.";

// Tabs in order. Same values as INBOX_STATUSES (that module is server-only).
export const TOPIC_TABS = ["new", "saved", "skipped"] as const satisfies readonly InboxStatus[];
export type TopicTab = (typeof TOPIC_TABS)[number];

const TAB_LABELS: Record<TopicTab, string> = { new: "New", saved: "Saved", skipped: "Skipped" };

export const tabLabel = (tab: TopicTab): string => TAB_LABELS[tab];

type SearchParamValue = string | string[] | undefined;

const first = (value: SearchParamValue): string | undefined => (Array.isArray(value) ? value[0] : value);

const isTab = (value: string): value is TopicTab => (TOPIC_TABS as readonly string[]).includes(value);

export type TopicsParams = {
  status: TopicTab;
  // Raw `?brand=`; the data layer checks it is one of the owner's brands (else not_found).
  brandId: string | null;
  page: number;
};

// `?status=` (default new), `?brand=` (empty = all brands), `?page=` (positive integer, else 1).
export const parseTopicsParams = (params: Record<string, SearchParamValue>): TopicsParams => {
  const status = first(params.status)?.trim() ?? "";
  const brand = first(params.brand)?.trim() ?? "";
  const page = first(params.page)?.trim() ?? "";
  return {
    status: isTab(status) ? status : "new",
    brandId: brand === "" ? null : brand,
    page: /^\d{1,6}$/.test(page) && Number(page) >= 1 ? Number(page) : 1,
  };
};

// Defaults are left out, so every view has one URL: /topics, /topics?status=saved&brand=…&page=2.
export const topicsHref = ({ status = "new", brandId = null, page = 1 }: Partial<TopicsParams>): string => {
  const query = new URLSearchParams();
  if (status !== "new") query.set("status", status);
  if (brandId) query.set("brand", brandId);
  if (page > 1) query.set("page", String(page));
  const search = query.toString();
  return search ? `${TOPICS_PATH}?${search}` : TOPICS_PATH;
};

// Search panel (006 slice 4) ---------------------------------------------------------------------------

// Id of the "Search for topics" panel (the New tab's empty state links to it).
export const TOPICS_SEARCH_ID = "topics-search";

// The panel's brand: the filtered brand, else the first one.
export const defaultSearchBrandId = (brandId: string | null, brandIds: readonly string[]): string | null =>
  brandId && brandIds.includes(brandId) ? brandId : (brandIds[0] ?? null);

// Where a finished search's topics show. null = already on screen (New tab, page 1, all brands or the
// searched brand), so the refreshed list is enough. Else the New tab, filtered to the searched brand
// when a brand filter is on.
export const newTopicsHref = (view: TopicsParams, searchedBrandId: string): string | null => {
  const onScreen = view.status === "new" && view.page === 1 && (view.brandId === null || view.brandId === searchedBrandId);
  if (onScreen) return null;
  return topicsHref({ brandId: view.brandId === null ? null : searchedBrandId });
};

// Visible focus counter: "120 / 300".
export const focusCounter = (length: number, max: number): string => `${length} / ${max}`;

// Announced (politely, debounced) only near the limit, so typing doesn't chatter.
export const FOCUS_ANNOUNCE_LEFT = 50;

export const focusLeftMessage = (length: number, max: number): string => {
  const left = Math.max(0, max - length);
  if (left > FOCUS_ANNOUNCE_LEFT) return "";
  if (left === 0) return "Character limit reached.";
  return `${left} ${left === 1 ? "character" : "characters"} left.`;
};

// Triage ------------------------------------------------------------------------------------------------

export type TriageAction = { to: TopicTab; label: string };

// Buttons per tab, primary first.
export const TRIAGE_ACTIONS: Record<TopicTab, readonly TriageAction[]> = {
  new: [
    { to: "saved", label: "Save" },
    { to: "skipped", label: "Skip" },
  ],
  saved: [
    { to: "skipped", label: "Skip" },
    { to: "new", label: "Move to New" },
  ],
  skipped: [{ to: "new", label: "Restore" }],
};

// Announced after a move: "Saved.", "Skipped.", "Moved to New.", "Restored to New."
export const movedMessage = (from: TopicTab, to: TopicTab): string => {
  switch (to) {
    case "saved":
      return "Saved.";
    case "skipped":
      return "Skipped.";
    case "new":
      return from === "skipped" ? "Restored to New." : "Moved to New.";
    default: {
      const unreachable: never = to;
      return unreachable;
    }
  }
};

// Announced after Undo: "Moved back to New."
export const undoneMessage = (from: TopicTab): string => `Moved back to ${tabLabel(from)}.`;

// Score and dates -----------------------------------------------------------------------------------------

// 0.8234 → "0.82".
export const formatScore = (score: number): string => score.toFixed(2);

const exactDateTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const monthDay = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const monthDayYear = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const parseDate = (iso: string): Date | null => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
};

// The server's clock for one request (a Server Component renders once per request).
export const requestTime = (): number => Date.now();

// "Dec 22, 2026, 14:05 UTC" (for the `title` of the relative date).
export const formatExactUtc = (iso: string): string => {
  const date = parseDate(iso);
  return date ? `${exactDateTime.format(date)} UTC` : "Unknown date";
};

// "just now", "5 min ago", "3 h ago", "yesterday", "4 days ago", then "Dec 2" / "Dec 2, 2025".
export const formatRelativeDate = (iso: string, now: number): string => {
  const date = parseDate(iso);
  if (!date) return "—";
  const diff = Math.max(0, now - date.getTime());
  if (diff < MINUTE) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} min ago`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)} h ago`;
  if (diff < 2 * DAY) return "yesterday";
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)} days ago`;
  const sameYear = date.getUTCFullYear() === new Date(now).getUTCFullYear();
  return (sameYear ? monthDay : monthDayYear).format(date);
};

// Sources -------------------------------------------------------------------------------------------------

export const VISIBLE_SOURCES = 3;

export type SourceView = {
  // Publisher or host: "BBC News", "r/Anxiety", "psychologytoday.com".
  label: string;
  // The item's title without the publisher suffix Google News adds.
  title: string;
};

const hostOf = (url: string): string | null => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

// Google News titles end in " - Publisher".
const PUBLISHER_SUFFIX = /^(.+\S)\s+[-–—]\s+([^-–—]{1,80})$/;

export const sourceView = (source: TopicSource): SourceView => {
  const host = hostOf(source.url) ?? source.url;
  if (source.kind === "subreddits") {
    const name = source.ref.replace(/^\/?r\//i, "").trim();
    return { label: name ? `r/${name}` : host, title: source.title };
  }
  if (host === "news.google.com") {
    const match = PUBLISHER_SUFFIX.exec(source.title.trim());
    if (match?.[1] && match[2]) return { label: match[2].trim(), title: match[1] };
    return { label: "Google News", title: source.title };
  }
  return { label: host, title: source.title };
};

// "+2 more" for the sources past the first three.
export const moreSourcesLabel = (hidden: number): string => `+${hidden} more`;
