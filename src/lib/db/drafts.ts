import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { toFieldIssues } from "@/features/brands/schemas";
import { draftContentSchema, readDraftContent } from "@/features/blog/draft-schema";
import type { DraftContent, DraftIntent, StoredDraftContent } from "@/features/blog/draft-schema";
import { DRAFT_INTENTS } from "@/features/blog/draft-schema";
import {
  DRAFT_MOVE_MESSAGES,
  DRAFT_STATUSES,
  LIVE_DRAFT_STATUSES,
  OWNER_DRAFT_STATUSES,
  draftMoveRefusal,
} from "@/features/blog/draft-status";
import type { DraftStatus, LiveDraftStatus, OwnerDraftStatus } from "@/features/blog/draft-status";
import { getCurrentUser } from "@/lib/auth/current-user";
import type { BrandResult } from "@/lib/db/brands";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

export type { DraftStatus, LiveDraftStatus, OwnerDraftStatus };

// Drafts queue and draft page (007), app side. Uses the cookie-bound server client, so RLS applies;
// rows are still filtered by owner_id because admin / super_admin can read every owner's drafts. Reads
// cookies: call only inside <Suspense> or from server actions. The `...For(client, ownerId, ...)`
// cores take the client explicitly so the local DB tests can run them as real signed-in users.
// Owners may approve / unapprove and edit content while pending_review (drafts_guard_owner_changes
// trigger); reject goes through reject_draft(), which also puts the topic back to saved. Everything
// else (create, finish, fail, publish) is task side: `@/lib/db/drafts-tasks` (service role).

type DbClient = SupabaseClient<Database>;

export type DraftResult<T> = BrandResult<T>;
type CoreResult<T> = Exclude<DraftResult<T>, { status: "not_configured" }>;

export const DRAFTS_PAGE_SIZE = 20;

export type DraftChannel = "blog" | "instagram";

export type DraftListItem = {
  id: string;
  brandId: string;
  brandName: string;
  topicId: string;
  topicTitle: string;
  channel: DraftChannel;
  status: DraftStatus;
  // From content; "" while generating.
  title: string;
  wordCount: number | null;
  intent: DraftIntent | null;
  error: string | null;
  publishedRef: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type DraftDetail = DraftListItem & {
  jobId: string | null;
  content: StoredDraftContent;
};

export type DraftPage = {
  drafts: DraftListItem[];
  total: number;
  // Effective 1-based page (clamped like the topics inbox) and the number of pages (≥ 1).
  page: number;
  pageCount: number;
  pageSize: number;
};

export type DraftCounts = Record<DraftStatus, number>;

export type ListDraftsInput = {
  // One status, or several (the "To review" tab shows pending_review with generating / failed).
  status: DraftStatus | readonly DraftStatus[];
  brandId?: string | null;
  // 1-based; anything that isn't a positive integer reads as 1.
  page?: number | string | null;
};

export const DRAFT_MESSAGES = {
  notSignedIn: "You're signed out. Sign in again.",
  loadFailed: "Couldn't load drafts. Check the connection and try again.",
  loadOneFailed: "Couldn't load this draft. Check the connection and try again.",
  countFailed: "Couldn't count drafts. Check the connection and try again.",
  updateFailed: "Couldn't save the draft. Try again.",
  invalidStatus: "A draft can only be approved, sent back to review or rejected.",
  invalidContent: "Some fields need fixing.",
  changed: "This draft changed in the meantime. Reload it and try again.",
  ...DRAFT_MOVE_MESSAGES,
} as const;

const INSUFFICIENT_PRIVILEGE = "42501";
const RANGE_NOT_SATISFIABLE = "PGRST103";
const NO_DATA_FOUND = "P0002";
const RAISE_EXCEPTION = "P0001";

// Single literals (not concatenated) so the generated query parser can type the rows.
const LIST_COLUMNS =
  "id, brand_id, topic_id, channel, status, error, published_ref, published_at, created_at, updated_at, title:content->>title, word_count:content->wordCount, intent:content->>intent, brands!inner(name), topics!inner(title)";
const DETAIL_COLUMNS =
  "id, brand_id, topic_id, channel, status, error, published_ref, published_at, created_at, updated_at, job_id, content, brands!inner(name), topics!inner(title)";

const idSchema = z.uuid();
const statusSchema = z.enum(DRAFT_STATUSES);
const ownerStatusSchema = z.enum(OWNER_DRAFT_STATUSES);
const pageSchema = z.coerce.number().int().min(1).catch(1);
const channelSchema = z.enum(["blog", "instagram"]);
const intentSchema = z.enum(DRAFT_INTENTS).nullable().catch(null);
const wordCountSchema = z.number().int().min(0).nullable().catch(null);

type BaseColumns = {
  id: string;
  brand_id: string;
  topic_id: string;
  channel: string;
  status: DraftStatus;
  error: string | null;
  published_ref: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  brands: { name: string };
  topics: { title: string };
};
type ListColumns = BaseColumns & { title: string | null; word_count: unknown; intent: string | null };
type DetailColumns = BaseColumns & { job_id: string | null; content: unknown };

const toBase = (
  row: BaseColumns,
  fields: { title: string; wordCount: number | null; intent: DraftIntent | null },
): DraftListItem | null => {
  const channel = channelSchema.safeParse(row.channel);
  if (!channel.success) return null;
  return {
    id: row.id,
    brandId: row.brand_id,
    brandName: row.brands.name,
    topicId: row.topic_id,
    topicTitle: row.topics.title,
    channel: channel.data,
    status: row.status,
    ...fields,
    error: row.error?.trim() ? row.error : null,
    publishedRef: row.published_ref,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
};

const toListItem = (row: ListColumns): DraftListItem | null =>
  toBase(row, {
    title: typeof row.title === "string" ? row.title : "",
    wordCount: wordCountSchema.parse(row.word_count ?? null),
    intent: intentSchema.parse(row.intent),
  });

const toDetail = (row: DetailColumns): DraftDetail | null => {
  const content = readDraftContent(row.content);
  const base = toBase(row, { title: content.title, wordCount: content.wordCount, intent: content.intent });
  return base ? { ...base, jobId: row.job_id, content } : null;
};

// Unexpected failures are logged (message only, no row data) and turned into a readable message.
const guard = async <T>(step: string, message: string, run: () => Promise<CoreResult<T>>): Promise<CoreResult<T>> => {
  try {
    return await run();
  } catch (error) {
    console.error(`${step} failed:`, error instanceof Error ? error.message : "unknown error");
    return { status: "error", message };
  }
};

const checkBrandFilter = async (
  client: DbClient,
  ownerId: string,
  brandId: string | null | undefined,
): Promise<"ok" | "not_found"> => {
  if (brandId === undefined || brandId === null || brandId === "") return "ok";
  if (!idSchema.safeParse(brandId).success) return "not_found";
  const { data, error } = await client.from("brands").select("id").eq("id", brandId).eq("owner_id", ownerId).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? "ok" : "not_found";
};

const pageCountOf = (total: number): number => Math.max(1, Math.ceil(total / DRAFTS_PAGE_SIZE));

const countFor = async (
  client: DbClient,
  ownerId: string,
  statuses: readonly DraftStatus[],
  brandId: string | null,
): Promise<number> => {
  let query = client.from("drafts").select("id", { count: "exact", head: true }).eq("owner_id", ownerId).in("status", statuses);
  if (brandId) query = query.eq("brand_id", brandId);
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count ?? 0;
};

const readDetail = async (client: DbClient, ownerId: string, id: string): Promise<DraftDetail | null> => {
  const { data, error } = await client.from("drafts").select(DETAIL_COLUMNS).eq("id", id).eq("owner_id", ownerId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const detail = toDetail(data);
  if (!detail) throw new Error("draft has an unknown channel");
  return detail;
};

const isGuardError = (error: { code: string; message: string }, message: string): boolean =>
  error.code === INSUFFICIENT_PRIVILEGE && error.message.includes(message);

// Cores -------------------------------------------------------------------------------------------------

// One page of the owner's drafts with the given status(es), newest first, optionally for one brand.
// Invalid page → 1; past the last page → the last page. An unknown or someone else's brand: not_found.
export const listDraftsFor = (client: DbClient, ownerId: string, input: ListDraftsInput): Promise<CoreResult<DraftPage>> => {
  const statuses = z.array(statusSchema).min(1).safeParse(typeof input.status === "string" ? [input.status] : [...input.status]);
  if (!statuses.success) return Promise.resolve({ status: "error", message: DRAFT_MESSAGES.loadFailed });
  const requested = pageSchema.parse(input.page ?? 1);

  return guard<DraftPage>("listDrafts", DRAFT_MESSAGES.loadFailed, async () => {
    if ((await checkBrandFilter(client, ownerId, input.brandId)) === "not_found") return { status: "not_found" };
    const brandId = input.brandId ? input.brandId : null;

    const fetchPage = async (page: number) => {
      const from = (page - 1) * DRAFTS_PAGE_SIZE;
      let query = client
        .from("drafts")
        .select(LIST_COLUMNS, { count: "exact" })
        .eq("owner_id", ownerId)
        .in("status", statuses.data);
      if (brandId) query = query.eq("brand_id", brandId);
      return query
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + DRAFTS_PAGE_SIZE - 1);
    };

    let page = requested;
    let result = await fetchPage(page);
    const pastEnd = result.error?.code === RANGE_NOT_SATISFIABLE || (!result.error && result.data.length === 0 && page > 1);
    if (pastEnd) {
      page = pageCountOf(await countFor(client, ownerId, statuses.data, brandId));
      result = await fetchPage(page);
    }
    if (result.error) throw new Error(result.error.message);

    const rows: ListColumns[] = result.data;
    const total = result.count ?? rows.length;
    return {
      status: "ok",
      drafts: rows.flatMap((row) => toListItem(row) ?? []),
      total,
      page,
      pageCount: pageCountOf(total),
      pageSize: DRAFTS_PAGE_SIZE,
    };
  });
};

// The owner's draft counts per status (all brands, or one brand). Unknown / foreign brand: not_found.
export const countDraftsFor = (
  client: DbClient,
  ownerId: string,
  input: { brandId?: string | null } = {},
): Promise<CoreResult<{ counts: DraftCounts }>> =>
  guard<{ counts: DraftCounts }>("countDrafts", DRAFT_MESSAGES.countFailed, async () => {
    if ((await checkBrandFilter(client, ownerId, input.brandId)) === "not_found") return { status: "not_found" };
    const brandId = input.brandId ? input.brandId : null;
    const values = await Promise.all(DRAFT_STATUSES.map((status) => countFor(client, ownerId, [status], brandId)));
    const counts = Object.fromEntries(DRAFT_STATUSES.map((status, index) => [status, values[index] ?? 0]));
    // Built from DRAFT_STATUSES, so every key is present.
    return { status: "ok", counts: counts as DraftCounts };
  });

// One of the owner's drafts with its topic title and brand name.
export const getDraftFor = (client: DbClient, ownerId: string, id: string): Promise<CoreResult<{ draft: DraftDetail }>> => {
  if (!idSchema.safeParse(id).success) return Promise.resolve({ status: "not_found" });
  return guard<{ draft: DraftDetail }>("getDraft", DRAFT_MESSAGES.loadOneFailed, async () => {
    const draft = await readDetail(client, ownerId, id);
    return draft ? { status: "ok", draft } : { status: "not_found" };
  });
};

// A topic as the blog writer's start sees it (007 slice 2): the owner's topic, its brand and status,
// and the id of its live blog draft (generating / pending_review / approved), if any. The topic
// card (slice 3) can use it for "Open draft".
export type TopicDraftState = {
  topicId: string;
  brandId: string;
  topicStatus: string;
  liveDraftId: string | null;
};

export const getTopicDraftStateFor = (
  client: DbClient,
  ownerId: string,
  topicId: string,
): Promise<CoreResult<{ topic: TopicDraftState }>> => {
  if (!idSchema.safeParse(topicId).success) return Promise.resolve({ status: "not_found" });
  return guard<{ topic: TopicDraftState }>("getTopicDraftState", DRAFT_MESSAGES.loadOneFailed, async () => {
    const topic = await client
      .from("topics")
      .select("id, brand_id, status, brands!inner(owner_id)")
      .eq("id", topicId)
      .eq("brands.owner_id", ownerId)
      .maybeSingle();
    if (topic.error) throw new Error(topic.error.message);
    if (!topic.data) return { status: "not_found" };

    const live = await client
      .from("drafts")
      .select("id")
      .eq("topic_id", topicId)
      .eq("owner_id", ownerId)
      .eq("channel", "blog")
      .in("status", LIVE_DRAFT_STATUSES)
      .limit(1)
      .maybeSingle();
    if (live.error) throw new Error(live.error.message);
    return {
      status: "ok",
      topic: {
        topicId: topic.data.id,
        brandId: topic.data.brand_id,
        topicStatus: topic.data.status,
        liveDraftId: live.data?.id ?? null,
      },
    };
  });
};

// Live blog drafts (generating / pending_review / approved) for a page of topics, one query (slice 3:
// the topic card shows "Writing…" or "Open draft"). Keyed by topic id; topics without one are absent.
// Ids that aren't uuids are ignored.
export type TopicLiveDraft = { draftId: string; status: LiveDraftStatus };

const liveStatusSchema = z.enum(LIVE_DRAFT_STATUSES);

export const listLiveDraftsForTopicsFor = (
  client: DbClient,
  ownerId: string,
  topicIds: readonly string[],
): Promise<CoreResult<{ drafts: Record<string, TopicLiveDraft> }>> => {
  const ids = [...new Set(topicIds)].filter((id) => idSchema.safeParse(id).success);
  if (ids.length === 0) return Promise.resolve({ status: "ok", drafts: {} });
  return guard<{ drafts: Record<string, TopicLiveDraft> }>("listLiveDraftsForTopics", DRAFT_MESSAGES.loadFailed, async () => {
    const { data, error } = await client
      .from("drafts")
      .select("id, topic_id, status")
      .eq("owner_id", ownerId)
      .eq("channel", "blog")
      .in("topic_id", ids)
      .in("status", LIVE_DRAFT_STATUSES);
    if (error) throw new Error(error.message);
    const drafts: Record<string, TopicLiveDraft> = {};
    for (const row of data) {
      const status = liveStatusSchema.safeParse(row.status);
      if (status.success) drafts[row.topic_id] = { draftId: row.id, status: status.data };
    }
    return { status: "ok", drafts };
  });
};

// Saves edited content (validated with draftContentSchema; field issues on failure). Only while the
// draft is pending_review.
export const updateDraftContentFor = (
  client: DbClient,
  ownerId: string,
  id: string,
  content: unknown,
): Promise<CoreResult<{ draft: DraftDetail }>> => {
  if (!idSchema.safeParse(id).success) return Promise.resolve({ status: "not_found" });
  const parsed = draftContentSchema.safeParse(content);
  if (!parsed.success) {
    const issues = toFieldIssues(parsed.error);
    return Promise.resolve({ status: "error", message: issues[0]?.message ?? DRAFT_MESSAGES.invalidContent, issues });
  }
  const next: DraftContent = parsed.data;

  return guard<{ draft: DraftDetail }>("updateDraftContent", DRAFT_MESSAGES.updateFailed, async () => {
    const updated = await client
      .from("drafts")
      .update({ content: next })
      .eq("id", id)
      .eq("owner_id", ownerId)
      .eq("status", "pending_review")
      .select("id")
      .maybeSingle();
    if (updated.error) {
      if (isGuardError(updated.error, "draft_content_locked")) return { status: "error", message: DRAFT_MESSAGES.edit };
      throw new Error(updated.error.message);
    }
    const draft = await readDetail(client, ownerId, id);
    if (!draft) return { status: "not_found" };
    if (!updated.data) return { status: "error", message: DRAFT_MESSAGES.edit };
    return { status: "ok", draft };
  });
};

// Approve (pending_review → approved), unapprove (approved → pending_review) or reject
// (pending_review → rejected, topic back to saved, via reject_draft()). Other moves are refused with
// a readable message.
export const setDraftStatusFor = (
  client: DbClient,
  ownerId: string,
  id: string,
  next: OwnerDraftStatus,
): Promise<CoreResult<{ draft: DraftDetail }>> => {
  if (!idSchema.safeParse(id).success) return Promise.resolve({ status: "not_found" });
  const target = ownerStatusSchema.safeParse(next);
  if (!target.success) return Promise.resolve({ status: "error", message: DRAFT_MESSAGES.invalidStatus });

  return guard<{ draft: DraftDetail }>("setDraftStatus", DRAFT_MESSAGES.updateFailed, async () => {
    const current = await readDetail(client, ownerId, id);
    if (!current) return { status: "not_found" };
    const refusal = draftMoveRefusal(current.status, target.data);
    if (refusal) return { status: "error", message: refusal };

    if (target.data === "rejected") {
      const { error } = await client.rpc("reject_draft", { p_draft: id });
      if (error) {
        if (error.code === NO_DATA_FOUND) return { status: "not_found" };
        if (error.code === RAISE_EXCEPTION && error.message.includes("draft_status_move")) {
          return { status: "error", message: DRAFT_MESSAGES.reject };
        }
        throw new Error(error.message);
      }
    } else {
      const updated = await client
        .from("drafts")
        .update({ status: target.data })
        .eq("id", id)
        .eq("owner_id", ownerId)
        .eq("status", current.status)
        .select("id")
        .maybeSingle();
      if (updated.error) {
        if (isGuardError(updated.error, "draft_status_move")) {
          return { status: "error", message: draftMoveRefusal(current.status, target.data) ?? DRAFT_MESSAGES.changed };
        }
        throw new Error(updated.error.message);
      }
      if (!updated.data) return { status: "error", message: DRAFT_MESSAGES.changed };
    }

    const draft = await readDetail(client, ownerId, id);
    return draft ? { status: "ok", draft } : { status: "not_found" };
  });
};

// Cookie-bound actions ------------------------------------------------------------------------------------

type Context = { status: "ok"; client: DbClient; ownerId: string } | { status: "not_configured" } | { status: "error"; message: string };

// Request-time APIs (cookies, connection) run outside the cores' try so Next's prerender signals pass through.
const getContext = async (): Promise<Context> => {
  const client = await createSupabaseServerClient();
  if (!client) return { status: "not_configured" };
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: DRAFT_MESSAGES.notSignedIn };
  return { status: "ok", client, ownerId: user.id };
};

const withContext = async <T>(run: (client: DbClient, ownerId: string) => Promise<CoreResult<T>>): Promise<DraftResult<T>> => {
  const context = await getContext();
  if (context.status !== "ok") return context;
  return run(context.client, context.ownerId);
};

export const listDrafts = (input: ListDraftsInput): Promise<DraftResult<DraftPage>> =>
  withContext((client, ownerId) => listDraftsFor(client, ownerId, input));

export const countDrafts = (input: { brandId?: string | null } = {}): Promise<DraftResult<{ counts: DraftCounts }>> =>
  withContext((client, ownerId) => countDraftsFor(client, ownerId, input));

export const getDraft = (id: string): Promise<DraftResult<{ draft: DraftDetail }>> =>
  withContext((client, ownerId) => getDraftFor(client, ownerId, id));

export const getTopicDraftState = (topicId: string): Promise<DraftResult<{ topic: TopicDraftState }>> =>
  withContext((client, ownerId) => getTopicDraftStateFor(client, ownerId, topicId));

export const listLiveDraftsForTopics = (
  topicIds: readonly string[],
): Promise<DraftResult<{ drafts: Record<string, TopicLiveDraft> }>> =>
  withContext((client, ownerId) => listLiveDraftsForTopicsFor(client, ownerId, topicIds));

export const updateDraftContent = (id: string, content: unknown): Promise<DraftResult<{ draft: DraftDetail }>> =>
  withContext((client, ownerId) => updateDraftContentFor(client, ownerId, id, content));

export const setDraftStatus = (id: string, next: OwnerDraftStatus): Promise<DraftResult<{ draft: DraftDetail }>> =>
  withContext((client, ownerId) => setDraftStatusFor(client, ownerId, id, next));
