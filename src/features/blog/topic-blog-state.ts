import { BLOG_MESSAGES, formatRegenerateFailed } from "@/features/blog/blog-draft-state";
import type { BlogDraftPollState, StartBlogDraftState } from "@/features/blog/blog-draft-state";
import type { LiveDraftStatus } from "@/features/blog/draft-status";

// Blog draft on a topic card (007 slice 3): what the card shows. Pure and client-safe.

export const TOPIC_BLOG_MESSAGES = {
  writing: "Writing…",
  ready: "Draft ready",
  hasDraft: "This topic has a draft.",
  stillWriting: "Still writing. The draft will be in Drafts when it's done.",
  checkFailed: "Couldn't check the draft. Check the connection and try again.",
  rejected: "The draft was rejected. Start a new one if you like.",
} as const;

// - `idle`: Blog draft button;
// - `writing`: started (draftId null until the action answers); Save / Skip are off;
// - `ready`: the draft is waiting for review (the topic is `used` and leaves the list on refresh);
// - `live`: the topic already has a live draft (server data or a refused start), Open draft;
// - `timeout`: polling stopped while still generating, Open draft;
// - `failed`: the write failed (Retry = regenerate that draft);
// - `error`: refused or broken (Retry = start again, or check again when draftId is set).
export type TopicBlogView =
  | { status: "idle" }
  | { status: "writing"; draftId: string | null }
  | { status: "ready"; draftId: string }
  | { status: "live"; draftId: string | null; message: string | null }
  | { status: "timeout"; draftId: string }
  | { status: "failed"; draftId: string; message: string }
  | { status: "error"; draftId: string | null; message: string };

export type TopicLiveDraftView = { draftId: string; status: LiveDraftStatus };

// From the server's live draft for the topic (listLiveDraftsForTopics).
export const initialBlogView = (live: TopicLiveDraftView | null): TopicBlogView => {
  if (!live) return { status: "idle" };
  return live.status === "generating"
    ? { status: "writing", draftId: live.draftId }
    : { status: "live", draftId: live.draftId, message: null };
};

// The start / regenerate action's answer.
export const startToBlogView = (state: StartBlogDraftState): TopicBlogView => {
  switch (state.status) {
    case "started":
      return { status: "writing", draftId: state.draftId };
    case "finished":
      return { status: "ready", draftId: state.draftId };
    case "failed":
      return { status: "failed", draftId: state.draftId, message: state.message };
    case "regenerate_failed":
      return { status: "failed", draftId: state.draftId, message: formatRegenerateFailed(state.message) };
    case "live_draft":
      return { status: "live", draftId: state.draftId, message: state.message };
    case "error":
      return { status: "error", draftId: null, message: state.message };
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
};

// One poll of a generating draft; null = still writing.
export const pollToBlogView = (result: BlogDraftPollState, draftId: string): TopicBlogView | null => {
  if (result.status === "error") return { status: "error", draftId, message: result.message };
  switch (result.draftStatus) {
    case "generating":
      return null;
    case "pending_review":
    case "approved":
    case "published":
      return { status: "ready", draftId };
    case "failed":
      return { status: "failed", draftId, message: result.error ?? BLOG_MESSAGES.failed };
    case "rejected":
      return { status: "error", draftId: null, message: TOPIC_BLOG_MESSAGES.rejected };
    default: {
      const unreachable: never = result.draftStatus;
      return unreachable;
    }
  }
};

export const isBlogBusy = (view: TopicBlogView): boolean => view.status === "writing";

export const draftHref = (draftId: string): string => `/drafts/${draftId}`;

// Inbox notice once a draft is ready (the card leaves the list, the link stays here).
export const draftReadyMessage = (title: string): string => `Draft ready for “${title}”.`;
