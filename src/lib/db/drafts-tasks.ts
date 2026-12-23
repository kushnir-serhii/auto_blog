import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { draftContentSchema, readDraftContent } from "@/features/blog/draft-schema";
import type { DraftContent, StoredDraftContent } from "@/features/blog/draft-schema";
import { LIVE_DRAFT_STATUSES } from "@/features/blog/draft-status";
import type { DraftStatus } from "@/features/blog/draft-status";
import type { Database } from "@/lib/supabase/database.types";

// Drafts, task side (007): writers create a draft (generating), finish it (pending_review + content,
// topic → used) or fail it (topic back to what it was); the publisher marks an approved draft
// published. `client` is the service-role client (`@/lib/supabase/service`), so there are no owner
// checks here and the drafts_guard_owner_changes / topics_guard_used_status triggers don't apply.
// Lint-blocked in app code (eslint.config.mjs); the app goes through `@/lib/db/drafts` (cookie client).
// Every step only moves from the status it expects, so a retried task never moves a draft twice.

type DbClient = SupabaseClient<Database>;

export class DraftDbError extends Error {
  readonly code: string | null;

  constructor(step: string, message: string, code: string | null = null) {
    super(`${step} failed: ${message}`);
    this.name = "DraftDbError";
    this.code = code;
  }
}

export type DraftChannel = "blog" | "instagram";
type InboxTopicStatus = "new" | "saved" | "skipped";

export type TaskDraft = {
  id: string;
  ownerId: string;
  brandId: string;
  topicId: string;
  channel: DraftChannel;
  status: DraftStatus;
  jobId: string | null;
  content: StoredDraftContent;
  error: string | null;
  publishedRef: string | null;
  publishedAt: string | null;
  // The topic's status before this draft made it `used` (restored when the draft fails).
  topicStatusBefore: InboxTopicStatus | null;
};

export type CreateDraftResult =
  | { status: "created"; draft: TaskDraft }
  // The topic already has a live blog draft (drafts_one_live_blog_per_topic).
  | { status: "live_draft_exists"; draftId: string | null };

const UNIQUE_VIOLATION = "23505";
const LIVE_INDEX = "drafts_one_live_blog_per_topic";

const DRAFT_COLUMNS =
  "id, owner_id, brand_id, topic_id, channel, status, job_id, content, error, published_ref, published_at, topic_status_before";

const idSchema = z.uuid();
const channelSchema = z.enum(["blog", "instagram"]);
const inboxStatusSchema = z.enum(["new", "saved", "skipped"]);
const errorTextSchema = z.string().trim().min(1).max(1_000);
const publishedSchema = z.object({ ref: z.string().trim().min(1).max(200), at: z.iso.datetime({ offset: true }) });

type DraftColumns = Database["public"]["Tables"]["drafts"]["Row"];
type SelectedColumns = Pick<
  DraftColumns,
  | "id"
  | "owner_id"
  | "brand_id"
  | "topic_id"
  | "channel"
  | "status"
  | "job_id"
  | "content"
  | "error"
  | "published_ref"
  | "published_at"
  | "topic_status_before"
>;

const toTaskDraft = (row: SelectedColumns): TaskDraft => {
  const channel = channelSchema.safeParse(row.channel);
  if (!channel.success) throw new DraftDbError("readDraft", `unknown channel ${row.channel}`);
  const before = inboxStatusSchema.safeParse(row.topic_status_before);
  return {
    id: row.id,
    ownerId: row.owner_id,
    brandId: row.brand_id,
    topicId: row.topic_id,
    channel: channel.data,
    status: row.status,
    jobId: row.job_id,
    content: readDraftContent(row.content),
    error: row.error,
    publishedRef: row.published_ref,
    publishedAt: row.published_at,
    topicStatusBefore: before.success ? before.data : null,
  };
};

export const getTaskDraft = async (client: DbClient, draftId: string): Promise<TaskDraft | null> => {
  const id = idSchema.parse(draftId);
  const { data, error } = await client.from("drafts").select(DRAFT_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new DraftDbError("getTaskDraft", error.message, error.code);
  return data ? toTaskDraft(data) : null;
};

const requireDraft = async (client: DbClient, step: string, draftId: string): Promise<TaskDraft> => {
  const draft = await getTaskDraft(client, draftId);
  if (!draft) throw new DraftDbError(step, "draft not found");
  return draft;
};

const findLiveBlogDraft = async (client: DbClient, topicId: string): Promise<string | null> => {
  const { data, error } = await client
    .from("drafts")
    .select("id")
    .eq("topic_id", topicId)
    .eq("channel", "blog")
    .in("status", LIVE_DRAFT_STATUSES)
    .maybeSingle();
  if (error) throw new DraftDbError("findLiveBlogDraft", error.message, error.code);
  return data?.id ?? null;
};

// Topic -------------------------------------------------------------------------------------------------

// The topic is taken by a draft. Idempotent.
export const markTopicUsed = async (client: DbClient, topicId: string): Promise<void> => {
  const id = idSchema.parse(topicId);
  const { error } = await client.from("topics").update({ status: "used" }).eq("id", id);
  if (error) throw new DraftDbError("markTopicUsed", error.message, error.code);
};

// A used topic goes back to `status` (default saved), unless another of its drafts still needs it
// (generating / pending_review / approved / published). Returns whether it changed.
export const releaseTopic = async (
  client: DbClient,
  topicId: string,
  options: { status?: InboxTopicStatus; exceptDraftId?: string } = {},
): Promise<boolean> => {
  const id = idSchema.parse(topicId);
  const status = inboxStatusSchema.parse(options.status ?? "saved");
  let others = client
    .from("drafts")
    .select("id", { count: "exact", head: true })
    .eq("topic_id", id)
    .in("status", [...LIVE_DRAFT_STATUSES, "published"]);
  if (options.exceptDraftId) others = others.neq("id", idSchema.parse(options.exceptDraftId));
  const { count, error: countError } = await others;
  if (countError) throw new DraftDbError("releaseTopic", countError.message, countError.code);
  if ((count ?? 0) > 0) return false;

  const { data, error } = await client.from("topics").update({ status }).eq("id", id).eq("status", "used").select("id");
  if (error) throw new DraftDbError("releaseTopic", error.message, error.code);
  return data.length > 0;
};

// Draft steps -------------------------------------------------------------------------------------------

// A new blog draft in `generating` for the topic (its brand and owner come from the topic). Refused
// when the topic already has a live blog draft. Remembers the topic's status for failDraft.
export const createDraft = async (
  client: DbClient,
  input: { topicId: string; jobId?: string | null; channel?: DraftChannel },
): Promise<CreateDraftResult> => {
  const topicId = idSchema.parse(input.topicId);
  const jobId = input.jobId ? idSchema.parse(input.jobId) : null;
  const channel = channelSchema.parse(input.channel ?? "blog");

  const topic = await client.from("topics").select("id, brand_id, status, brands!inner(owner_id)").eq("id", topicId).maybeSingle();
  if (topic.error) throw new DraftDbError("createDraft", topic.error.message, topic.error.code);
  if (!topic.data) throw new DraftDbError("createDraft", "topic not found");

  const before = inboxStatusSchema.safeParse(topic.data.status);
  const { data, error } = await client
    .from("drafts")
    .insert({
      owner_id: topic.data.brands.owner_id,
      brand_id: topic.data.brand_id,
      topic_id: topicId,
      channel,
      content: {},
      status: "generating",
      job_id: jobId,
      // A topic that is already `used` (e.g. by a published draft) goes back to saved.
      topic_status_before: before.success ? before.data : "saved",
    })
    .select(DRAFT_COLUMNS)
    .single();
  if (error) {
    if (error.code === UNIQUE_VIOLATION && error.message.includes(LIVE_INDEX)) {
      return { status: "live_draft_exists", draftId: await findLiveBlogDraft(client, topicId) };
    }
    throw new DraftDbError("createDraft", error.message, error.code);
  }
  return { status: "created", draft: toTaskDraft(data) };
};

// generating → pending_review with validated content; the topic becomes used. A retry after success
// (already pending_review) returns the draft unchanged.
export const finishDraft = async (client: DbClient, draftId: string, content: DraftContent): Promise<TaskDraft> => {
  const id = idSchema.parse(draftId);
  const parsed = draftContentSchema.parse(content);
  const { data, error } = await client
    .from("drafts")
    .update({ status: "pending_review", content: parsed, error: null })
    .eq("id", id)
    .eq("status", "generating")
    .select(DRAFT_COLUMNS)
    .maybeSingle();
  if (error) throw new DraftDbError("finishDraft", error.message, error.code);

  const draft = data ? toTaskDraft(data) : await requireDraft(client, "finishDraft", id);
  if (draft.status !== "pending_review") {
    throw new DraftDbError("finishDraft", `draft is ${draft.status}, expected generating`);
  }
  await markTopicUsed(client, draft.topicId);
  return draft;
};

// generating → failed with a readable error; the topic goes back to its status before the draft
// (if it was made used and nothing else needs it). A retry after failure returns the draft unchanged.
export const failDraft = async (client: DbClient, draftId: string, message: string): Promise<TaskDraft> => {
  const id = idSchema.parse(draftId);
  const text = errorTextSchema.parse(message);
  const { data, error } = await client
    .from("drafts")
    .update({ status: "failed", error: text })
    .eq("id", id)
    .eq("status", "generating")
    .select(DRAFT_COLUMNS)
    .maybeSingle();
  if (error) throw new DraftDbError("failDraft", error.message, error.code);

  const draft = data ? toTaskDraft(data) : await requireDraft(client, "failDraft", id);
  if (draft.status !== "failed") throw new DraftDbError("failDraft", `draft is ${draft.status}, expected generating`);
  await releaseTopic(client, draft.topicId, { status: draft.topicStatusBefore ?? "saved", exceptDraftId: draft.id });
  return draft;
};

// approved → published with the commit sha (or IG media id) and time. A retry with the same ref
// returns the draft unchanged; any other status is refused (publishers run for approved drafts only).
export const markDraftPublished = async (
  client: DbClient,
  draftId: string,
  published: { ref: string; at: string },
): Promise<TaskDraft> => {
  const id = idSchema.parse(draftId);
  const { ref, at } = publishedSchema.parse(published);
  const { data, error } = await client
    .from("drafts")
    .update({ status: "published", published_ref: ref, published_at: at, error: null })
    .eq("id", id)
    .eq("status", "approved")
    .select(DRAFT_COLUMNS)
    .maybeSingle();
  if (error) throw new DraftDbError("markDraftPublished", error.message, error.code);
  if (data) return toTaskDraft(data);

  const draft = await requireDraft(client, "markDraftPublished", id);
  if (draft.status === "published" && draft.publishedRef === ref) return draft;
  throw new DraftDbError("markDraftPublished", `draft is ${draft.status}, expected approved`);
};

// A publish attempt failed: the draft stays approved and shows the error.
export const setDraftPublishError = async (client: DbClient, draftId: string, message: string): Promise<void> => {
  const id = idSchema.parse(draftId);
  const text = errorTextSchema.parse(message);
  const { error } = await client.from("drafts").update({ error: text }).eq("id", id).eq("status", "approved");
  if (error) throw new DraftDbError("setDraftPublishError", error.message, error.code);
};
