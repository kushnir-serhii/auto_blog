import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { BLOG_MESSAGES } from "@/features/blog/blog-draft-state";
import type { StartBlogDraftState } from "@/features/blog/blog-draft-state";
import { blogNoteSchema } from "@/features/blog/blog-prompt";
import { BLOG_EST_COINS, readableWriteError, writeBlogDraft } from "@/features/blog/write-blog-draft";
import type { BlogWriteDeps } from "@/features/blog/write-blog-draft";
import { getBrandFor } from "@/lib/db/brands";
import { getDraftFor, getTopicDraftStateFor } from "@/lib/db/drafts";
import { createDraft, failDraft, getTaskDraft, restartDraft } from "@/lib/db/drafts-tasks";
import { createJob, setJobStatus } from "@/lib/db/jobs";
import type { Database } from "@/lib/supabase/database.types";
import { setUsageSink } from "@/lib/usage/record-usage";
import { SupabaseUsageSink } from "@/lib/usage/supabase-usage-sink";

// Blog draft start and regenerate (007 slice 2), the cores of the server actions, testable with
// explicit clients (like startScoutRunFor):
// - `user` is the signed-in owner's client (RLS): the topic / draft and its brand must be theirs, so
//   the service role never works for someone else;
// - `admin` is the service-role client: jobs, drafts, ledger and usage writes.
// Start: the topic must be new or saved, its brand must have Blog writer on, and it must not have a
// live blog draft (else `live_draft` with that draft's id). A write job (fixed id) and the draft
// (generating, fixed id) are created, then `blog-write` is queued on Trigger.dev with the job id as
// idempotency key, or the same pipeline runs inline (local dev without Trigger.dev env).
// Regenerate: a pending_review or failed draft goes back to generating with a new write job (its
// content stays until the new article lands) and an optional note (≤ 500 chars). If the rewrite
// fails, a draft that had an article goes back to pending_review with it (`regenerate_failed`).

type DbClient = SupabaseClient<Database>;

export type BlogWritePayload = { draftId: string; jobId: string; note?: string };

export type StartBlogDraftClients = { user: DbClient; admin: DbClient };

export type StartBlogDraftDeps = {
  // Queues `blog-write` on Trigger.dev (idempotency key = job id). Unset = run inline.
  trigger?: (payload: BlogWritePayload) => Promise<void>;
  // Passed to writeBlogDraft on the inline path (tests: a fake LLM).
  run?: BlogWriteDeps;
  newId?: () => string;
};

const START_STATUSES = ["new", "saved"];
const idSchema = z.uuid();

const logFailure = (step: string, error: unknown): void => {
  // Name and message only: DB / LLM errors here never carry keys, prompts or article text.
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
  console.error(`${step} failed:`, detail);
};

const liveDraft = (draftId: string | null): StartBlogDraftState => ({
  status: "live_draft",
  draftId,
  message: BLOG_MESSAGES.liveDraft,
});

const moduleEnabled = async (user: DbClient, ownerId: string, brandId: string): Promise<StartBlogDraftState | null> => {
  const brand = await getBrandFor(user, ownerId, brandId);
  if (brand.status === "not_found") return { status: "error", message: BLOG_MESSAGES.topicNotFound };
  if (brand.status === "error") return { status: "error", message: brand.message };
  const on = brand.brand.modules.some((item) => item.module === "blog_writer" && item.enabled);
  return on ? null : { status: "error", message: BLOG_MESSAGES.moduleOff };
};

// Queues the write or runs it inline; the draft is already generating with this job id.
const runWrite = async (
  admin: DbClient,
  payload: BlogWritePayload,
  deps: StartBlogDraftDeps,
): Promise<StartBlogDraftState> => {
  const { draftId, jobId } = payload;
  if (deps.trigger) {
    try {
      await deps.trigger(payload);
    } catch (error) {
      logFailure("triggerBlogWrite", error);
      await failDraft(admin, draftId, BLOG_MESSAGES.failed).catch(() => undefined);
      await setJobStatus(admin, jobId, "failed", "trigger failed").catch(() => undefined);
      return { status: "error", message: BLOG_MESSAGES.failed };
    }
    return { status: "started", draftId, jobId };
  }

  // The Next server process always writes to the same database, so pointing the module-wide usage
  // sink at it is fine (configure-usage-sink is task-only and lint-blocked here).
  setUsageSink(new SupabaseUsageSink(admin));
  try {
    await writeBlogDraft(payload, admin, deps.run);
    return { status: "finished", draftId, jobId };
  } catch (error) {
    logFailure("writeBlogDraft", error);
    // writeBlogDraft fails the draft itself; read back what the owner will see.
    const draft = await getTaskDraft(admin, draftId).catch(() => null);
    if (draft?.status === "pending_review") {
      // A regenerate that failed and kept the previous article (error set), or one that finished.
      return draft.error ? { status: "regenerate_failed", draftId, jobId, message: draft.error } : { status: "finished", draftId, jobId };
    }
    return { status: "failed", draftId, jobId, message: draft?.error ?? readableWriteError(error) };
  }
};

export const startBlogDraftFor = async (
  clients: StartBlogDraftClients,
  ownerId: string,
  input: { topicId: string },
  deps: StartBlogDraftDeps = {},
): Promise<StartBlogDraftState> => {
  const { user, admin } = clients;
  if (!idSchema.safeParse(input.topicId).success) return { status: "error", message: BLOG_MESSAGES.topicNotFound };

  const topic = await getTopicDraftStateFor(user, ownerId, input.topicId);
  if (topic.status === "not_found") return { status: "error", message: BLOG_MESSAGES.topicNotFound };
  if (topic.status === "error") return { status: "error", message: topic.message };
  const { brandId, topicStatus, liveDraftId, topicId } = topic.topic;
  if (liveDraftId) return liveDraft(liveDraftId);
  if (!START_STATUSES.includes(topicStatus)) return { status: "error", message: BLOG_MESSAGES.topicStatus };

  const refusal = await moduleEnabled(user, ownerId, brandId);
  if (refusal) return refusal;

  const newId = deps.newId ?? randomUUID;
  const draftId = newId();
  const jobId = newId();
  try {
    await createJob(admin, { id: jobId, ownerId, brandId, kind: "write", refId: draftId, estCoins: BLOG_EST_COINS });
    const created = await createDraft(admin, { id: draftId, topicId, jobId });
    if (created.status === "live_draft_exists") {
      // Another start won the race (drafts_one_live_blog_per_topic).
      await setJobStatus(admin, jobId, "cancelled", "topic already has a live draft").catch(() => undefined);
      return liveDraft(created.draftId);
    }
  } catch (error) {
    logFailure("startBlogDraft", error);
    await setJobStatus(admin, jobId, "failed", "start failed").catch(() => undefined);
    return { status: "error", message: BLOG_MESSAGES.failed };
  }

  return runWrite(admin, { draftId, jobId }, deps);
};

export const regenerateBlogDraftFor = async (
  clients: StartBlogDraftClients,
  ownerId: string,
  input: { draftId: string; note?: unknown },
  deps: StartBlogDraftDeps = {},
): Promise<StartBlogDraftState> => {
  const { user, admin } = clients;
  const parsedNote = blogNoteSchema.safeParse(input.note === null ? undefined : input.note);
  if (!parsedNote.success) return { status: "error", message: BLOG_MESSAGES.noteTooLong };
  const note = parsedNote.data;

  const found = await getDraftFor(user, ownerId, input.draftId);
  if (found.status === "not_found") return { status: "error", message: BLOG_MESSAGES.draftNotFound };
  if (found.status === "error") return { status: "error", message: found.message };
  const { draft } = found;
  if (draft.channel !== "blog") return { status: "error", message: BLOG_MESSAGES.draftNotFound };
  if (draft.status !== "pending_review" && draft.status !== "failed") {
    return { status: "error", message: BLOG_MESSAGES.notRegeneratable };
  }

  const refusal = await moduleEnabled(user, ownerId, draft.brandId);
  if (refusal) return refusal;

  const jobId = (deps.newId ?? randomUUID)();
  try {
    await createJob(admin, { id: jobId, ownerId, brandId: draft.brandId, kind: "write", refId: draft.id, estCoins: BLOG_EST_COINS });
    const restarted = await restartDraft(admin, draft.id, jobId);
    if (restarted.status !== "restarted") {
      await setJobStatus(admin, jobId, "cancelled", `restart refused: ${restarted.status}`).catch(() => undefined);
      return restarted.status === "live_draft_exists"
        ? liveDraft(restarted.draftId)
        : { status: "error", message: BLOG_MESSAGES.notRegeneratable };
    }
  } catch (error) {
    logFailure("regenerateBlogDraft", error);
    await setJobStatus(admin, jobId, "failed", "start failed").catch(() => undefined);
    return { status: "error", message: BLOG_MESSAGES.failed };
  }

  return runWrite(admin, { draftId: draft.id, jobId, ...(note ? { note } : {}) }, deps);
};
