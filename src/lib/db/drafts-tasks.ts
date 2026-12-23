import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { draftContentSchema, readDraftContent } from "@/features/blog/draft-schema";
import type { DraftContent, StoredDraftContent } from "@/features/blog/draft-schema";
import { LIVE_DRAFT_STATUSES } from "@/features/blog/draft-status";
import type { DraftStatus } from "@/features/blog/draft-status";
import { topicSourceSchema } from "@/lib/db/topics";
import type { TopicSource } from "@/lib/db/topics";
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
// `id` (optional) fixes the draft id, so its write job can point at it (jobs.ref_id) before it exists.
export const createDraft = async (
  client: DbClient,
  input: { id?: string; topicId: string; jobId?: string | null; channel?: DraftChannel },
): Promise<CreateDraftResult> => {
  const draftId = input.id ? idSchema.parse(input.id) : undefined;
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
      ...(draftId ? { id: draftId } : {}),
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

// A failed regenerate of a draft that already had an article: generating → pending_review with its
// previous content untouched and `error` = the readable failure (the owner's next edit / approve
// clears it, drafts_clear_error_on_owner_change). The topic stays (or becomes) used. A retry after
// the revert returns the draft unchanged.
export const revertDraft = async (client: DbClient, draftId: string, message: string): Promise<TaskDraft> => {
  const id = idSchema.parse(draftId);
  const text = errorTextSchema.parse(message);
  const { data, error } = await client
    .from("drafts")
    .update({ status: "pending_review", error: text })
    .eq("id", id)
    .eq("status", "generating")
    .select(DRAFT_COLUMNS)
    .maybeSingle();
  if (error) throw new DraftDbError("revertDraft", error.message, error.code);

  const draft = data ? toTaskDraft(data) : await requireDraft(client, "revertDraft", id);
  if (draft.status !== "pending_review") {
    throw new DraftDbError("revertDraft", `draft is ${draft.status}, expected generating`);
  }
  await markTopicUsed(client, draft.topicId);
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

export const RESTARTABLE_DRAFT_STATUSES = ["pending_review", "failed"] as const satisfies readonly DraftStatus[];

export type RestartDraftResult =
  | { status: "restarted"; draft: TaskDraft }
  // A failed draft's topic got another live blog draft in the meantime.
  | { status: "live_draft_exists"; draftId: string | null }
  // Not pending_review / failed (any more): the draft's current status.
  | { status: "not_restartable"; draftStatus: DraftStatus };

const isRestartable = (status: DraftStatus): boolean => RESTARTABLE_DRAFT_STATUSES.some((value) => value === status);

// Regenerate (007): pending_review | failed → generating with a new write job; the previous content
// stays until the new one lands (finishDraft). A failed draft's topic was released, so its current
// inbox status becomes the one to restore if this run fails too.
export const restartDraft = async (client: DbClient, draftId: string, jobId: string): Promise<RestartDraftResult> => {
  const id = idSchema.parse(draftId);
  const job = idSchema.parse(jobId);
  const draft = await requireDraft(client, "restartDraft", id);
  if (!isRestartable(draft.status)) return { status: "not_restartable", draftStatus: draft.status };

  let before = draft.topicStatusBefore;
  if (draft.status === "failed") {
    const topic = await client.from("topics").select("status").eq("id", draft.topicId).maybeSingle();
    if (topic.error) throw new DraftDbError("restartDraft", topic.error.message, topic.error.code);
    const current = inboxStatusSchema.safeParse(topic.data?.status);
    if (current.success) before = current.data;
  }

  const { data, error } = await client
    .from("drafts")
    .update({ status: "generating", job_id: job, error: null, topic_status_before: before })
    .eq("id", id)
    .eq("status", draft.status)
    .select(DRAFT_COLUMNS)
    .maybeSingle();
  if (error) {
    if (error.code === UNIQUE_VIOLATION && error.message.includes(LIVE_INDEX)) {
      return { status: "live_draft_exists", draftId: await findLiveBlogDraft(client, draft.topicId) };
    }
    throw new DraftDbError("restartDraft", error.message, error.code);
  }
  if (!data) {
    const current = await requireDraft(client, "restartDraft", id);
    return { status: "not_restartable", draftStatus: current.status };
  }
  return { status: "restarted", draft: toTaskDraft(data) };
};

// What the blog writer needs for one draft: the draft, its topic, its brand and the brand's
// blog_writer module row (enabled + raw config; read it with readBlogWriterConfig).
export type DraftWriteContext = {
  draft: TaskDraft;
  topic: { id: string; title: string; angle: string | null; status: string; sources: TopicSource[] };
  brand: { id: string; name: string; nichePrompt: string; voicePrompt: string | null; languages: string[] };
  blogWriter: { enabled: boolean; config: unknown };
};

const toTopicSources = (value: unknown): TopicSource[] =>
  (Array.isArray(value) ? value : []).flatMap((item) => {
    const parsed = topicSourceSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });

export const getDraftWriteContext = async (client: DbClient, draftId: string): Promise<DraftWriteContext | null> => {
  const draft = await getTaskDraft(client, draftId);
  if (!draft) return null;

  const [topic, brand, module] = await Promise.all([
    client.from("topics").select("id, title, angle, status, sources").eq("id", draft.topicId).maybeSingle(),
    client.from("brands").select("id, name, niche_prompt, voice_prompt, languages").eq("id", draft.brandId).maybeSingle(),
    client.from("brand_modules").select("enabled, config").eq("brand_id", draft.brandId).eq("module", "blog_writer").maybeSingle(),
  ]);
  if (topic.error) throw new DraftDbError("getDraftWriteContext", topic.error.message, topic.error.code);
  if (brand.error) throw new DraftDbError("getDraftWriteContext", brand.error.message, brand.error.code);
  if (module.error) throw new DraftDbError("getDraftWriteContext", module.error.message, module.error.code);
  // Both cascade-delete the draft, so a missing one means it is being deleted right now.
  if (!topic.data || !brand.data) return null;

  return {
    draft,
    topic: {
      id: topic.data.id,
      title: topic.data.title,
      angle: topic.data.angle,
      status: topic.data.status,
      sources: toTopicSources(topic.data.sources),
    },
    brand: {
      id: brand.data.id,
      name: brand.data.name,
      nichePrompt: brand.data.niche_prompt,
      voicePrompt: brand.data.voice_prompt,
      languages: brand.data.languages,
    },
    blogWriter: { enabled: module.data?.enabled ?? false, config: module.data?.config ?? {} },
  };
};

// A publish attempt failed: the draft stays approved and shows the error.
export const setDraftPublishError = async (client: DbClient, draftId: string, message: string): Promise<void> => {
  const id = idSchema.parse(draftId);
  const text = errorTextSchema.parse(message);
  const { error } = await client.from("drafts").update({ error: text }).eq("id", id).eq("status", "approved");
  if (error) throw new DraftDbError("setDraftPublishError", error.message, error.code);
};
