import type { DraftIntent, QuizCta } from "@/features/blog/draft-schema";
import type { DraftStatus } from "@/features/blog/draft-status";

// Drafts queue (007 slice 4): URL state and labels. Pure and client-safe.

export const DRAFTS_PATH = "/drafts";
export const DRAFTS_DESCRIPTION = "Read, edit and approve drafts. Nothing is published without you.";
export const DRAFT_REMINDER = "No medical claims · check every source link before approving";

// Tabs in order; "To review" also shows drafts being written and failed ones, with their state.
export const DRAFT_TABS = ["review", "approved", "published", "rejected"] as const;
export type DraftTab = (typeof DRAFT_TABS)[number];

export const DRAFT_TAB_STATUSES: Record<DraftTab, readonly DraftStatus[]> = {
  review: ["pending_review", "generating", "failed"],
  approved: ["approved"],
  published: ["published"],
  rejected: ["rejected"],
};

const TAB_LABELS: Record<DraftTab, string> = {
  review: "To review",
  approved: "Approved",
  published: "Published",
  rejected: "Rejected",
};

export const draftTabLabel = (tab: DraftTab): string => TAB_LABELS[tab];

// The tab a draft of this status is listed under.
export const tabOfStatus = (status: DraftStatus): DraftTab => {
  switch (status) {
    case "generating":
    case "pending_review":
    case "failed":
      return "review";
    case "approved":
      return "approved";
    case "published":
      return "published";
    case "rejected":
      return "rejected";
    default: {
      const unreachable: never = status;
      return unreachable;
    }
  }
};

export const tabCount = (tab: DraftTab, counts: Record<DraftStatus, number>): number =>
  DRAFT_TAB_STATUSES[tab].reduce((sum, status) => sum + counts[status], 0);

type SearchParamValue = string | string[] | undefined;

const first = (value: SearchParamValue): string | undefined => (Array.isArray(value) ? value[0] : value);

const isTab = (value: string): value is DraftTab => (DRAFT_TABS as readonly string[]).includes(value);

export type DraftsParams = {
  tab: DraftTab;
  // Raw `?brand=`; the data layer checks it is one of the owner's brands (else not_found).
  brandId: string | null;
  page: number;
};

// `?tab=` (default review), `?brand=` (empty = all brands), `?page=` (positive integer, else 1).
export const parseDraftsParams = (params: Record<string, SearchParamValue>): DraftsParams => {
  const tab = first(params.tab)?.trim() ?? "";
  const brand = first(params.brand)?.trim() ?? "";
  const page = first(params.page)?.trim() ?? "";
  return {
    tab: isTab(tab) ? tab : "review",
    brandId: brand === "" ? null : brand,
    page: /^\d{1,6}$/.test(page) && Number(page) >= 1 ? Number(page) : 1,
  };
};

// Defaults are left out, so every view has one URL: /drafts, /drafts?tab=approved&brand=…&page=2.
export const draftsHref = ({ tab = "review", brandId = null, page = 1 }: Partial<DraftsParams>): string => {
  const query = new URLSearchParams();
  if (tab !== "review") query.set("tab", tab);
  if (brandId) query.set("brand", brandId);
  if (page > 1) query.set("page", String(page));
  const search = query.toString();
  return search ? `${DRAFTS_PATH}?${search}` : DRAFTS_PATH;
};

// Status, intent and quiz teaser labels ----------------------------------------------------------------

const STATUS_LABELS: Record<DraftStatus, string> = {
  generating: "Writing…",
  pending_review: "To review",
  approved: "Approved",
  published: "Published",
  rejected: "Rejected",
  failed: "Failed",
};

export const draftStatusLabel = (status: DraftStatus): string => STATUS_LABELS[status];

const INTENT_LABELS: Record<DraftIntent, string> = {
  quick_answer: "Quick answer",
  explainer: "Explainer",
  guide: "Complete guide",
};

export const intentLabel = (intent: DraftIntent): string => INTENT_LABELS[intent];

export const QUIZ_CTA_LABELS: Record<QuizCta, string> = {
  panic: "Panic quiz",
  anxiety: "Anxiety quiz",
  racingThoughts: "Racing thoughts quiz",
  sleep: "Sleep quiz",
  default: "General quiz",
};

export const quizCtaLabel = (cta: QuizCta | null): string => (cta ? QUIZ_CTA_LABELS[cta] : "None");

const wordFormat = new Intl.NumberFormat("en-US");

// 1342 → "1,342 words"; null → null (still writing).
export const formatWordCount = (count: number | null): string | null =>
  count === null ? null : `${wordFormat.format(count)} ${count === 1 ? "word" : "words"}`;

// "Uses about 20 coins".
export const coinsEstimateLabel = (coins: number): string => `Uses about ${wordFormat.format(coins)} coins`;

// Shown for a draft whose content has no title yet (being written, or a broken first write).
export const UNTITLED_DRAFT = "Untitled draft";
