import type { DraftStatus } from "@/features/blog/draft-status";

// Blog draft start / regenerate (007): action results and owner-facing messages. Pure and
// client-safe, so the topic card (slice 3) and the draft page (slice 4) can import it.

export const BLOG_MESSAGES = {
  liveDraft: "This topic already has a draft.",
  moduleOff: "Turn on Blog writer for this brand first.",
  topicNotFound: "This topic doesn't exist anymore.",
  topicStatus: "Only new or saved topics can get a blog draft.",
  draftNotFound: "This draft doesn't exist anymore.",
  notRegeneratable: "Only a draft waiting for review or a failed draft can be regenerated.",
  noteTooLong: "Keep the note to 500 characters or fewer.",
  noCoins: "Not enough coins for an article.",
  invalidOutput: "The writer's article didn't pass the checks, even after a retry. Try again.",
  timeout: "The writer took too long. Try again.",
  failed: "Writing the article failed. Try again.",
  superseded: "A newer write replaced this one.",
  notConfigured: "Blog drafts aren't available: Supabase isn't configured.",
  notSignedIn: "You're signed out. Sign in again.",
} as const;

// Result of startBlogDraftAction / regenerateBlogDraftAction:
// - `started`: queued on Trigger.dev; poll getBlogDraftStatusAction(draftId) until it isn't generating;
// - `finished`: ran inline (local dev) and the draft is pending_review;
// - `failed`: ran inline and the draft is failed (`message` = its error; offer Retry = regenerate);
// - `regenerate_failed`: ran inline, the rewrite failed and the draft is back to pending_review with
//   its previous article (`message` = the failure, also in drafts.error until the owner acts);
// - `live_draft`: refused, the topic already has a live blog draft (`draftId` to link it, null if it
//   couldn't be read back);
// - `error`: refused or broken before a draft run started (nothing changed).
export type StartBlogDraftState =
  | { status: "started"; draftId: string; jobId: string }
  | { status: "finished"; draftId: string; jobId: string }
  | { status: "failed"; draftId: string; jobId: string; message: string }
  | { status: "regenerate_failed"; draftId: string; jobId: string; message: string }
  | { status: "live_draft"; draftId: string | null; message: string }
  | { status: "error"; message: string };

// "Regenerate failed: … Your previous draft is unchanged."
export const formatRegenerateFailed = (message: string): string =>
  `Regenerate failed: ${message} Your previous draft is unchanged.`;

// Result of getBlogDraftStatusAction (polling). A pending_review draft with `error` set = its last
// regenerate failed and the previous article is shown (formatRegenerateFailed).
export type BlogDraftPollState =
  | { status: "ok"; draftStatus: DraftStatus; jobId: string | null; error: string | null }
  | { status: "error"; message: string };
