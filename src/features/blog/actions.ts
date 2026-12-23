"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { BLOG_MESSAGES } from "@/features/blog/blog-draft-state";
import type { BlogDraftPollState, StartBlogDraftState } from "@/features/blog/blog-draft-state";
import { regenerateBlogDraftFor, startBlogDraftFor } from "@/features/blog/start-blog-draft";
import type { StartBlogDraftClients } from "@/features/blog/start-blog-draft";
import { triggerBlogWrite } from "@/features/blog/trigger-blog-write";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getDraft } from "@/lib/db/drafts";
import { getTriggerEnv } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Blog draft (topic card) and Regenerate (draft page), spec 007. Thin: the logic lives in
// start-blog-draft.ts.

const idSchema = z.uuid();

type Setup =
  | { status: "ok"; clients: StartBlogDraftClients; ownerId: string; useTrigger: boolean }
  | { status: "error"; message: string };

const setup = async (): Promise<Setup> => {
  const client = await createSupabaseServerClient();
  if (!client) return { status: "error", message: BLOG_MESSAGES.notConfigured };
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: BLOG_MESSAGES.notSignedIn };
  try {
    const admin = createSupabaseAdminClient();
    if (!admin) return { status: "error", message: BLOG_MESSAGES.notConfigured };
    return { status: "ok", clients: { user: client, admin }, ownerId: user.id, useTrigger: getTriggerEnv() !== null };
  } catch (error) {
    console.error("blog action env invalid:", error instanceof Error ? error.message : "unknown error");
    return { status: "error", message: BLOG_MESSAGES.failed };
  }
};

const revalidate = (state: StartBlogDraftState): void => {
  if (state.status === "error") return;
  revalidatePath("/topics");
  revalidatePath("/drafts");
  if (state.draftId) revalidatePath(`/drafts/${state.draftId}`);
};

export const startBlogDraftAction = async (topicId: string): Promise<StartBlogDraftState> => {
  if (!idSchema.safeParse(topicId).success) return { status: "error", message: BLOG_MESSAGES.topicNotFound };
  const ready = await setup();
  if (ready.status !== "ok") return ready;
  const state = await startBlogDraftFor(ready.clients, ready.ownerId, { topicId }, {
    trigger: ready.useTrigger ? triggerBlogWrite : undefined,
  });
  revalidate(state);
  return state;
};

// `note`: optional owner text for this rewrite (≤ 500 chars, validated in regenerateBlogDraftFor).
export const regenerateBlogDraftAction = async (draftId: string, note?: string): Promise<StartBlogDraftState> => {
  if (!idSchema.safeParse(draftId).success) return { status: "error", message: BLOG_MESSAGES.draftNotFound };
  const ready = await setup();
  if (ready.status !== "ok") return ready;
  const state = await regenerateBlogDraftFor(ready.clients, ready.ownerId, { draftId, note }, {
    trigger: ready.useTrigger ? triggerBlogWrite : undefined,
  });
  revalidate(state);
  return state;
};

// Polled (e.g. every 2 s) while a Trigger.dev write is going: done when draftStatus isn't generating.
export const getBlogDraftStatusAction = async (draftId: string): Promise<BlogDraftPollState> => {
  if (!idSchema.safeParse(draftId).success) return { status: "error", message: BLOG_MESSAGES.draftNotFound };
  const result = await getDraft(draftId);
  switch (result.status) {
    case "ok":
      return { status: "ok", draftStatus: result.draft.status, jobId: result.draft.jobId, error: result.draft.error };
    case "not_found":
      return { status: "error", message: BLOG_MESSAGES.draftNotFound };
    case "not_configured":
      return { status: "error", message: BLOG_MESSAGES.notConfigured };
    case "error":
      return { status: "error", message: result.message };
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
};
