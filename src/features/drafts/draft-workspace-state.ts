import { BLOG_MESSAGES } from "@/features/blog/blog-draft-state";
import type { BlogDraftPollState, StartBlogDraftState } from "@/features/blog/blog-draft-state";

// Draft page (007 slice 4) client state helpers. Pure and client-safe.

export const DRAFT_PAGE_MESSAGES = {
  saved: "Saved.",
  approved: "Approved. It's in the Approved tab now.",
  unapproved: "Back to review. You can edit it again.",
  rejected: "Rejected. The topic is back in Saved.",
  newVersion: "New version ready.",
  stillWriting: "Still writing. Check again in a minute.",
  checkFailed: "Couldn't check the draft. Check the connection and try again.",
  failed: "Something went wrong. Try again.",
} as const;

// What the page shows on top of the server data:
// - `edit` / `regenerate` / `reject`: the matching panel is open;
// - `view`: the draft as it is.
export type DraftMode = "view" | "edit" | "regenerate" | "reject";

// A result line. `id` re-keys it so a repeated message is announced again.
export type DraftNotice = { kind: "ok" | "error"; id: number; message: string };
export type DraftNoticeDraft = Omit<DraftNotice, "id">;

// After a regenerate action: poll (Trigger.dev), a notice, or nothing (a failure shows in the page's
// state panel once the action's revalidation lands).
export type RegenerateOutcome =
  | { type: "poll"; draftId: string }
  | { type: "notice"; notice: DraftNoticeDraft }
  | { type: "none" };

export const regenerateOutcome = (state: StartBlogDraftState): RegenerateOutcome => {
  switch (state.status) {
    case "started":
      return { type: "poll", draftId: state.draftId };
    case "finished":
      return { type: "notice", notice: { kind: "ok", message: DRAFT_PAGE_MESSAGES.newVersion } };
    case "failed":
    case "regenerate_failed":
      return { type: "none" };
    case "live_draft":
    case "error":
      return { type: "notice", notice: { kind: "error", message: state.message } };
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
};

// One poll of a generating draft: null = still writing; otherwise the notice to show (or none).
export const pollOutcome = (result: BlogDraftPollState): { notice: DraftNoticeDraft | null } | null => {
  if (result.status === "error") return { notice: { kind: "error", message: result.message || DRAFT_PAGE_MESSAGES.checkFailed } };
  switch (result.draftStatus) {
    case "generating":
      return null;
    case "pending_review":
      return { notice: result.error ? null : { kind: "ok", message: DRAFT_PAGE_MESSAGES.newVersion } };
    case "failed":
    case "approved":
    case "published":
    case "rejected":
      return { notice: null };
    default: {
      const unreachable: never = result.draftStatus;
      return unreachable;
    }
  }
};

export const safeRegenerateError: StartBlogDraftState = { status: "error", message: BLOG_MESSAGES.failed };
