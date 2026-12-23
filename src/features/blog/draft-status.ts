import type { Database } from "@/lib/supabase/database.types";

// Draft statuses and the moves an owner may make (007). The DB enforces the same rules
// (drafts_guard_owner_changes trigger, reject_draft()); this module gives readable refusals before a
// write. Pure: no server-only imports.

export type DraftStatus = Database["public"]["Enums"]["draft_status"];

// Mirrors the draft_status enum, in pipeline order.
export const DRAFT_STATUSES = [
  "generating",
  "pending_review",
  "approved",
  "rejected",
  "published",
  "failed",
] as const satisfies readonly DraftStatus[];

// Statuses that hold the topic's one live blog draft (drafts_one_live_blog_per_topic).
export const LIVE_DRAFT_STATUSES = ["generating", "pending_review", "approved"] as const satisfies readonly DraftStatus[];
export type LiveDraftStatus = (typeof LIVE_DRAFT_STATUSES)[number];

// What an owner may set: approve, unapprove (back to review) and reject.
export const OWNER_DRAFT_STATUSES = ["pending_review", "approved", "rejected"] as const satisfies readonly DraftStatus[];
export type OwnerDraftStatus = (typeof OWNER_DRAFT_STATUSES)[number];

export const DRAFT_MOVE_MESSAGES = {
  approve: "Only a draft waiting for review can be approved.",
  unapprove: "Only an approved draft can go back to review.",
  reject: "Only a draft waiting for review can be rejected. Unapprove it first if it's approved.",
  edit: "Only a draft waiting for review can be edited.",
  same: "The draft already has this status.",
} as const;

// null = allowed; otherwise why not.
export const draftMoveRefusal = (from: DraftStatus, to: OwnerDraftStatus): string | null => {
  if (from === to) return DRAFT_MOVE_MESSAGES.same;
  switch (to) {
    case "approved":
      return from === "pending_review" ? null : DRAFT_MOVE_MESSAGES.approve;
    case "pending_review":
      return from === "approved" ? null : DRAFT_MOVE_MESSAGES.unapprove;
    case "rejected":
      return from === "pending_review" ? null : DRAFT_MOVE_MESSAGES.reject;
    default: {
      const unreachable: never = to;
      return unreachable;
    }
  }
};

export const isDraftEditable = (status: DraftStatus): boolean => status === "pending_review";
