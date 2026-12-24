"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DRAFT_FAQ_MAX } from "@/features/blog/draft-schema";
import { DRAFT_NEEDS_FIXING, toDraftContentInput, toDraftFieldErrors } from "@/features/drafts/draft-form-state";
import type { DraftFormValues, DraftSaveState } from "@/features/drafts/draft-form-state";
import { DRAFTS_PATH } from "@/features/drafts/format";
import { DRAFT_MESSAGES, getDraft, setDraftStatus, updateDraftContent } from "@/lib/db/drafts";
import type { DraftResult, OwnerDraftStatus } from "@/lib/db/drafts";

// Edit / Approve / Unapprove / Reject on the draft page (007 slice 4). Regenerate is
// regenerateBlogDraftAction (blog feature).

export type DraftStatusActionState = { status: "ok" } | { status: "error"; message: string };

const NOT_CONFIGURED = "Drafts can't be changed: Supabase isn't configured.";
const NOT_FOUND = "This draft doesn't exist anymore.";

const idSchema = z.uuid();

// Loose shape only (strings, at most a few FAQ rows); the strict rules are draftContentSchema's.
const valuesSchema = z.object({
  title: z.string().max(10_000),
  description: z.string().max(10_000),
  slug: z.string().max(10_000),
  tags: z.string().max(10_000),
  quizCta: z.string().max(100),
  faq: z.array(z.object({ question: z.string().max(10_000), answer: z.string().max(10_000) })).max(DRAFT_FAQ_MAX + 5),
  body: z.string().max(200_000),
});

const revalidateDraft = (id: string): void => {
  revalidatePath(DRAFTS_PATH);
  revalidatePath(`${DRAFTS_PATH}/${id}`);
  revalidatePath("/topics");
};

const toError = (result: Exclude<DraftResult<unknown>, { status: "ok" }>): string => {
  switch (result.status) {
    case "not_configured":
      return NOT_CONFIGURED;
    case "not_found":
      return NOT_FOUND;
    case "error":
      return result.message;
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
};

export const saveDraftContentAction = async (id: string, values: DraftFormValues): Promise<DraftSaveState> => {
  if (!idSchema.safeParse(id).success) return { status: "error", message: NOT_FOUND, fieldErrors: {} };
  const parsed = valuesSchema.safeParse(values);
  if (!parsed.success) return { status: "error", message: DRAFT_MESSAGES.updateFailed, fieldErrors: {} };

  // The intent is the writer's; read it from the stored draft.
  const current = await getDraft(id);
  if (current.status !== "ok") return { status: "error", message: toError(current), fieldErrors: {} };

  const result = await updateDraftContent(id, toDraftContentInput(parsed.data, current.draft.content.intent));
  if (result.status === "ok") {
    revalidateDraft(id);
    return { status: "saved", wordCount: result.draft.wordCount ?? 0 };
  }
  if (result.status === "error" && result.issues?.length) {
    return { status: "error", message: DRAFT_NEEDS_FIXING, fieldErrors: toDraftFieldErrors(result.issues) };
  }
  return { status: "error", message: toError(result), fieldErrors: {} };
};

const moveDraft = async (id: string, next: OwnerDraftStatus): Promise<DraftStatusActionState> => {
  if (!idSchema.safeParse(id).success) return { status: "error", message: NOT_FOUND };
  const result = await setDraftStatus(id, next);
  if (result.status !== "ok") return { status: "error", message: toError(result) };
  revalidateDraft(id);
  return { status: "ok" };
};

export const approveDraftAction = async (id: string): Promise<DraftStatusActionState> => moveDraft(id, "approved");

export const unapproveDraftAction = async (id: string): Promise<DraftStatusActionState> => moveDraft(id, "pending_review");

// Rejected for good; the topic goes back to Saved (reject_draft()).
export const rejectDraftAction = async (id: string): Promise<DraftStatusActionState> => moveDraft(id, "rejected");
