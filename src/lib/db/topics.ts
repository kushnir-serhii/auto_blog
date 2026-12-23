import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { SOURCE_KINDS } from "@/features/brands/schemas";
import { DEDUPE_PROVIDERS, EMBEDDING_DIMENSIONS } from "@/lib/embeddings/providers";
import type { DedupeProvider } from "@/lib/embeddings/providers";
import type { Database } from "@/lib/supabase/database.types";

// Topics and their embeddings for the Topic Scout (004), task side. `client` is the service-role
// client (`@/lib/supabase/service`): owners can read topic_embeddings but never write them, and
// match_brand_topics() is service-role only. Lint-blocked in app code (eslint.config.mjs).

type DbClient = SupabaseClient<Database>;

export const TOPIC_TITLE_MAX = 300;
export const TOPIC_ANGLE_MAX = 1_000;
export const TOPICS_PER_INSERT_MAX = 20;
export const TOPIC_SOURCES_MAX = 20;

export class TopicDbError extends Error {
  readonly code: string | null;

  constructor(step: string, message: string, code: string | null = null) {
    super(`${step} failed: ${message}`);
    this.name = "TopicDbError";
    this.code = code;
  }
}

// One entry of `topics.sources`: the feed item a topic came from.
export const topicSourceSchema = z.object({
  title: z.string().trim().min(1).max(500),
  url: z.url({ protocol: /^https?$/ }).max(2_000),
  kind: z.enum(SOURCE_KINDS),
  // The brand source it came from: feed URL, subreddit name or search query.
  ref: z.string().trim().min(1).max(2_000),
});

export type TopicSource = z.output<typeof topicSourceSchema>;

const newTopicSchema = z.object({
  title: z.string().trim().min(1).max(TOPIC_TITLE_MAX),
  angle: z.string().trim().max(TOPIC_ANGLE_MAX).nullish(),
  sources: z.array(topicSourceSchema).max(TOPIC_SOURCES_MAX),
  score: z.number().min(0).max(1),
});

const insertTopicsSchema = z.object({
  jobId: z.uuid(),
  brandId: z.uuid(),
  topics: z.array(newTopicSchema).max(TOPICS_PER_INSERT_MAX),
});

export type NewTopic = z.input<typeof newTopicSchema>;
export type InsertTopicsInput = z.input<typeof insertTopicsSchema>;

const embeddingOf = (provider: DedupeProvider) =>
  z
    .array(z.number())
    .length(EMBEDDING_DIMENSIONS[provider], `${provider} embeddings have ${EMBEDDING_DIMENSIONS[provider]} dimensions`);

const saveEmbeddingsSchema = z
  .object({
    provider: z.enum(DEDUPE_PROVIDERS),
    model: z.string().trim().min(1).max(200),
    rows: z.array(z.object({ topicId: z.uuid(), brandId: z.uuid(), embedding: z.array(z.number()) })).max(100),
  })
  .superRefine((input, ctx) => {
    const schema = embeddingOf(input.provider);
    input.rows.forEach((row, index) => {
      const result = schema.safeParse(row.embedding);
      if (!result.success) {
        ctx.addIssue({ code: "custom", path: ["rows", index, "embedding"], message: result.error.issues[0]?.message ?? "invalid embedding" });
      }
    });
  });

export type SaveTopicEmbeddingsInput = z.input<typeof saveEmbeddingsSchema>;

const findSimilarSchema = z
  .object({
    brandId: z.uuid(),
    provider: z.enum(DEDUPE_PROVIDERS),
    embedding: z.array(z.number()),
    threshold: z.number().min(-1).max(1),
    limit: z.number().int().min(1).max(100).default(5),
  })
  .superRefine((input, ctx) => {
    const result = embeddingOf(input.provider).safeParse(input.embedding);
    if (!result.success) {
      ctx.addIssue({ code: "custom", path: ["embedding"], message: result.error.issues[0]?.message ?? "invalid embedding" });
    }
  });

export type FindSimilarTopicsInput = z.input<typeof findSimilarSchema>;

const similarRowSchema = z.object({ topic_id: z.uuid(), similarity: z.number() });

export type SimilarTopic = { topicId: string; similarity: number };

export type RecentTopic = { id: string; title: string; sourceUrls: string[] };

// Lenient read of stored `topics.sources`: keeps the string `url` of each entry, drops the rest.
const storedSourceUrlsSchema = z
  .array(z.unknown())
  .catch([])
  .transform((items) =>
    items.flatMap((item) => {
      const parsed = z.object({ url: z.string().min(1) }).safeParse(item);
      return parsed.success ? [parsed.data.url] : [];
    }),
  );

// pgvector text form; the generated types model `vector` columns and arguments as strings.
const toVectorLiteral = (values: readonly number[]): string => `[${values.join(",")}]`;

// Inserts the run's topics (status `new`) linked to the job; returns their ids in input order.
export const insertTopics = async (client: DbClient, input: InsertTopicsInput): Promise<string[]> => {
  const valid = insertTopicsSchema.parse(input);
  if (valid.topics.length === 0) return [];

  const rows = valid.topics.map((topic) => ({
    brand_id: valid.brandId,
    job_id: valid.jobId,
    title: topic.title,
    angle: topic.angle ? topic.angle : null,
    sources: topic.sources,
    score: topic.score,
  }));
  const { data, error } = await client.from("topics").insert(rows).select("id");
  if (error) throw new TopicDbError("insertTopics", error.message, error.code);
  if (data.length !== rows.length) throw new TopicDbError("insertTopics", `inserted ${data.length} of ${rows.length}`);
  return data.map((row) => row.id);
};

// Stores one embedding per topic for the provider. Upsert on (topic_id, provider), so a retried task
// rewrites the same rows instead of failing.
export const saveTopicEmbeddings = async (client: DbClient, input: SaveTopicEmbeddingsInput): Promise<void> => {
  const valid = saveEmbeddingsSchema.parse(input);
  if (valid.rows.length === 0) return;

  const rows = valid.rows.map((row) => ({
    topic_id: row.topicId,
    brand_id: row.brandId,
    provider: valid.provider,
    model: valid.model,
    embedding: toVectorLiteral(row.embedding),
  }));
  const { error } = await client.from("topic_embeddings").upsert(rows, { onConflict: "topic_id,provider" });
  if (error) throw new TopicDbError("saveTopicEmbeddings", error.message, error.code);
};

// Past topics of the brand with an embedding from the same provider whose cosine similarity is at
// least `threshold`, most similar first.
export const findSimilarTopics = async (client: DbClient, input: FindSimilarTopicsInput): Promise<SimilarTopic[]> => {
  const valid = findSimilarSchema.parse(input);
  const { data, error } = await client.rpc("match_brand_topics", {
    p_brand: valid.brandId,
    p_provider: valid.provider,
    p_embedding: toVectorLiteral(valid.embedding),
    p_threshold: valid.threshold,
    p_limit: valid.limit,
  });
  if (error) throw new TopicDbError("findSimilarTopics", error.message, error.code);
  return z
    .array(similarRowSchema)
    .parse(data)
    .map((row) => ({ topicId: row.topic_id, similarity: row.similarity }));
};

// The brand's newest `limit` topics (any status) with their source URLs: input for the basic
// dedupe and the scorer's "already covered" list.
export const recentTopics = async (client: DbClient, brandId: string, limit: number): Promise<RecentTopic[]> => {
  const id = z.uuid().parse(brandId);
  const n = z.number().int().min(1).max(500).parse(limit);
  const { data, error } = await client
    .from("topics")
    .select("id, title, sources")
    .eq("brand_id", id)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(n);
  if (error) throw new TopicDbError("recentTopics", error.message, error.code);
  return data.map((row) => ({ id: row.id, title: row.title, sourceUrls: storedSourceUrlsSchema.parse(row.sources) }));
};

export type JobTopic = { id: string; title: string; angle: string | null };

// Topics a scout job has already saved (a retried attempt checks this before saving again), oldest
// first.
export const listJobTopics = async (client: DbClient, jobId: string): Promise<JobTopic[]> => {
  const id = z.uuid().parse(jobId);
  const { data, error } = await client
    .from("topics")
    .select("id, title, angle")
    .eq("job_id", id)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });
  if (error) throw new TopicDbError("listJobTopics", error.message, error.code);
  return data;
};
