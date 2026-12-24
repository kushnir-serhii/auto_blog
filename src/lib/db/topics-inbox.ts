import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/current-user";
import type { BrandResult } from "@/lib/db/brands";
import { topicSourceSchema } from "@/lib/db/topics";
import type { TopicSource } from "@/lib/db/topics";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

export type { TopicSource };

// Topics inbox (006), app side: the owner's topics across their brands, counts per status and the
// Save / Skip triage. Uses the cookie-bound server client, so RLS applies; rows are still filtered by
// the brand's owner_id because admin / super_admin can read every owner's topics. Reads cookies: call
// only inside <Suspense> or from server actions. The `...For(client, ownerId, ...)` cores take the
// client explicitly so the local DB tests can run them as real signed-in users.
// `used` is set by writers (007+, service role) only; the topics_guard_used_status trigger enforces it.

type DbClient = SupabaseClient<Database>;

export type InboxResult<T> = BrandResult<T>;
type CoreResult<T> = Exclude<InboxResult<T>, { status: "not_configured" }>;

// Mirrors the `topics.status` check constraint.
export const TOPIC_STATUSES = ["new", "saved", "skipped", "used"] as const;
export type TopicStatus = (typeof TOPIC_STATUSES)[number];

// What an owner may set (Save / Skip / Undo / Restore).
export const INBOX_STATUSES = ["new", "saved", "skipped"] as const;
export type InboxStatus = (typeof INBOX_STATUSES)[number];

export const INBOX_PAGE_SIZE = 20;

export type InboxTopic = {
  id: string;
  brandId: string;
  brandName: string;
  title: string;
  angle: string | null;
  // 0..1; null when the row has none.
  score: number | null;
  status: TopicStatus;
  // Stored sources read leniently: entries that don't match the source shape are dropped.
  sources: TopicSource[];
  createdAt: string;
};

export type InboxPage = {
  topics: InboxTopic[];
  // Topics matching the filter (all pages).
  total: number;
  // Effective 1-based page (see listInboxTopicsFor) and the number of pages (≥ 1).
  page: number;
  pageCount: number;
  pageSize: number;
};

export type InboxCounts = Record<TopicStatus, number>;

export type ListInboxTopicsInput = {
  status: TopicStatus;
  brandId?: string | null;
  // 1-based; anything that isn't a positive integer reads as 1.
  page?: number | string | null;
};

export const TOPIC_MESSAGES = {
  notSignedIn: "You're signed out. Sign in again.",
  loadFailed: "Couldn't load topics. Check the connection and try again.",
  countFailed: "Couldn't count topics. Check the connection and try again.",
  updateFailed: "Couldn't change the topic. Try again.",
  invalidStatus: "A topic can only be moved to New, Saved or Skipped.",
  used: "This topic is already used for a draft, so it can't be moved.",
} as const;

const INSUFFICIENT_PRIVILEGE = "42501";
const USED_GUARD_MESSAGE = "topic_status_used";
// PostgREST: the requested range starts past the last row.
const RANGE_NOT_SATISFIABLE = "PGRST103";

const TOPIC_COLUMNS = "id, brand_id, title, angle, score, status, sources, created_at, brands!inner(name, owner_id)";

const idSchema = z.uuid();
const statusSchema = z.enum(TOPIC_STATUSES);
const inboxStatusSchema = z.enum(INBOX_STATUSES);
const pageSchema = z.coerce.number().int().min(1).catch(1);

type TopicColumns = {
  id: string;
  brand_id: string;
  title: string;
  angle: string | null;
  score: number | null;
  status: string;
  sources: unknown;
  created_at: string;
  brands: { name: string; owner_id: string };
};

// Lenient read of stored `topics.sources`: a non-array is empty, bad entries are dropped.
const readSources = (value: unknown): TopicSource[] => {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = topicSourceSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
};

const readScore = (value: unknown): number | null => {
  const parsed = z.coerce.number().min(0).max(1).safeParse(value);
  return value !== null && parsed.success ? parsed.data : null;
};

const toTopic = (row: TopicColumns): InboxTopic | null => {
  // A status outside the check constraint can't be stored; skip it rather than guess.
  const status = statusSchema.safeParse(row.status);
  if (!status.success) return null;
  return {
    id: row.id,
    brandId: row.brand_id,
    brandName: row.brands.name,
    title: row.title,
    angle: row.angle?.trim() ? row.angle : null,
    score: readScore(row.score),
    status: status.data,
    sources: readSources(row.sources),
    createdAt: row.created_at,
  };
};

const toTopics = (rows: TopicColumns[]): InboxTopic[] => rows.flatMap((row) => toTopic(row) ?? []);

// Unexpected failures are logged (message only, no row data) and turned into a readable message.
const guard = async <T>(step: string, message: string, run: () => Promise<CoreResult<T>>): Promise<CoreResult<T>> => {
  try {
    return await run();
  } catch (error) {
    console.error(`${step} failed:`, error instanceof Error ? error.message : "unknown error");
    return { status: "error", message };
  }
};

const ownsBrand = async (client: DbClient, ownerId: string, brandId: string): Promise<boolean> => {
  const { data, error } = await client.from("brands").select("id").eq("id", brandId).eq("owner_id", ownerId).maybeSingle();
  if (error) throw new Error(error.message);
  return data !== null;
};

// A brand filter must be a uuid of one of the owner's brands; null = all brands.
const checkBrandFilter = async (
  client: DbClient,
  ownerId: string,
  brandId: string | null | undefined,
): Promise<"ok" | "not_found"> => {
  if (brandId === undefined || brandId === null || brandId === "") return "ok";
  if (!idSchema.safeParse(brandId).success) return "not_found";
  return (await ownsBrand(client, ownerId, brandId)) ? "ok" : "not_found";
};

const pageCountOf = (total: number): number => Math.max(1, Math.ceil(total / INBOX_PAGE_SIZE));

const countFor = async (client: DbClient, ownerId: string, status: TopicStatus, brandId: string | null): Promise<number> => {
  let query = client
    .from("topics")
    .select("id, brands!inner(owner_id)", { count: "exact", head: true })
    .eq("brands.owner_id", ownerId)
    .eq("status", status);
  if (brandId) query = query.eq("brand_id", brandId);
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count ?? 0;
};

// Cores -------------------------------------------------------------------------------------------------

// One page of the owner's topics with `status`, newest first (created_at, then id), optionally for one
// brand. Pages are 1-based, 20 topics each. An invalid page reads as 1; a page past the last one is
// clamped to the last page (page 1 when there are no topics), and `page` says which page came back.
// An unknown or someone else's brand is not_found.
export const listInboxTopicsFor = (
  client: DbClient,
  ownerId: string,
  input: ListInboxTopicsInput,
): Promise<CoreResult<InboxPage>> => {
  const status = statusSchema.safeParse(input.status);
  if (!status.success) return Promise.resolve({ status: "error", message: TOPIC_MESSAGES.invalidStatus });
  const requested = pageSchema.parse(input.page ?? 1);

  return guard<InboxPage>("listInboxTopics", TOPIC_MESSAGES.loadFailed, async () => {
    if ((await checkBrandFilter(client, ownerId, input.brandId)) === "not_found") return { status: "not_found" };
    const brandId = input.brandId ? input.brandId : null;

    const fetchPage = async (page: number) => {
      const from = (page - 1) * INBOX_PAGE_SIZE;
      let query = client
        .from("topics")
        .select(TOPIC_COLUMNS, { count: "exact" })
        .eq("brands.owner_id", ownerId)
        .eq("status", status.data);
      if (brandId) query = query.eq("brand_id", brandId);
      return query
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, from + INBOX_PAGE_SIZE - 1);
    };

    let page = requested;
    let result = await fetchPage(page);
    const pastEnd = result.error?.code === RANGE_NOT_SATISFIABLE || (!result.error && result.data.length === 0 && page > 1);
    if (pastEnd) {
      const total = await countFor(client, ownerId, status.data, brandId);
      page = pageCountOf(total);
      result = await fetchPage(page);
    }
    if (result.error) throw new Error(result.error.message);

    const total = result.count ?? result.data.length;
    return {
      status: "ok",
      topics: toTopics(result.data),
      total,
      page,
      pageCount: pageCountOf(total),
      pageSize: INBOX_PAGE_SIZE,
    };
  });
};

// The owner's topic counts per status (all brands, or one brand). Unknown / foreign brand: not_found.
export const countInboxTopicsFor = (
  client: DbClient,
  ownerId: string,
  input: { brandId?: string | null } = {},
): Promise<CoreResult<{ counts: InboxCounts }>> =>
  guard<{ counts: InboxCounts }>("countInboxTopics", TOPIC_MESSAGES.countFailed, async () => {
    if ((await checkBrandFilter(client, ownerId, input.brandId)) === "not_found") return { status: "not_found" };
    const brandId = input.brandId ? input.brandId : null;
    const [fresh, saved, skipped, used] = await Promise.all(
      TOPIC_STATUSES.map((status) => countFor(client, ownerId, status, brandId)),
    );
    return { status: "ok", counts: { new: fresh ?? 0, saved: saved ?? 0, skipped: skipped ?? 0, used: used ?? 0 } };
  });

const isUsedGuard = (error: { code: string; message: string }): boolean =>
  error.code === INSUFFICIENT_PRIVILEGE && error.message.includes(USED_GUARD_MESSAGE);

// Moves one of the owner's topics to new / saved / skipped and returns the updated topic. A `used`
// topic is refused with a readable message (checked here, and by the DB trigger for races). Setting
// the status it already has is a no-op that still returns the topic.
export const setTopicStatusFor = (
  client: DbClient,
  ownerId: string,
  topicId: string,
  status: InboxStatus,
): Promise<CoreResult<{ topic: InboxTopic }>> => {
  if (!idSchema.safeParse(topicId).success) return Promise.resolve({ status: "not_found" });
  const next = inboxStatusSchema.safeParse(status);
  if (!next.success) return Promise.resolve({ status: "error", message: TOPIC_MESSAGES.invalidStatus });

  return guard<{ topic: InboxTopic }>("setTopicStatus", TOPIC_MESSAGES.updateFailed, async () => {
    const current = await client
      .from("topics")
      .select(TOPIC_COLUMNS)
      .eq("id", topicId)
      .eq("brands.owner_id", ownerId)
      .maybeSingle();
    if (current.error) throw new Error(current.error.message);
    if (!current.data) return { status: "not_found" };
    if (current.data.status === "used") return { status: "error", message: TOPIC_MESSAGES.used };

    const updated = await client
      .from("topics")
      .update({ status: next.data })
      .eq("id", topicId)
      .neq("status", "used")
      .select(TOPIC_COLUMNS)
      .maybeSingle();
    if (updated.error) {
      if (isUsedGuard(updated.error)) return { status: "error", message: TOPIC_MESSAGES.used };
      throw new Error(updated.error.message);
    }
    // No row: it became `used` (or was deleted) since it was read.
    if (!updated.data) return { status: "error", message: TOPIC_MESSAGES.used };
    const topic = toTopic(updated.data);
    if (!topic) throw new Error("updated topic has an unknown status");
    return { status: "ok", topic };
  });
};

// Cookie-bound actions ------------------------------------------------------------------------------------

type Context = { status: "ok"; client: DbClient; ownerId: string } | { status: "not_configured" } | { status: "error"; message: string };

// Request-time APIs (cookies, connection) run outside the cores' try so Next's prerender signals pass through.
const getContext = async (): Promise<Context> => {
  const client = await createSupabaseServerClient();
  if (!client) return { status: "not_configured" };
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: TOPIC_MESSAGES.notSignedIn };
  return { status: "ok", client, ownerId: user.id };
};

const withContext = async <T>(run: (client: DbClient, ownerId: string) => Promise<CoreResult<T>>): Promise<InboxResult<T>> => {
  const context = await getContext();
  if (context.status !== "ok") return context;
  return run(context.client, context.ownerId);
};

export const listInboxTopics = (input: ListInboxTopicsInput): Promise<InboxResult<InboxPage>> =>
  withContext((client, ownerId) => listInboxTopicsFor(client, ownerId, input));

export const countInboxTopics = (input: { brandId?: string | null } = {}): Promise<InboxResult<{ counts: InboxCounts }>> =>
  withContext((client, ownerId) => countInboxTopicsFor(client, ownerId, input));

export const setTopicStatus = (topicId: string, status: InboxStatus): Promise<InboxResult<{ topic: InboxTopic }>> =>
  withContext((client, ownerId) => setTopicStatusFor(client, ownerId, topicId, status));
