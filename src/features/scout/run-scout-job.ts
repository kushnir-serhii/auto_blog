import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { EMPTY_SOURCES } from "@/features/brands/schemas";
import type { Sources } from "@/features/brands/schemas";
import { cosineSimilarity } from "@/features/scout/dedupe/cosine-similarity";
import { dedupeItems, SIMILAR_LOOKUP_CONCURRENCY } from "@/features/scout/dedupe/dedupe-items";
import { DEDUPE_THRESHOLDS } from "@/features/scout/dedupe/dedupe-thresholds";
import { mapWithConcurrency } from "@/features/scout/dedupe/map-with-concurrency";
import { focusSchema, withFocusQuery } from "@/features/scout/focus";
import { pickTopics, selectScoringItems, topicEmbeddingText } from "@/features/scout/pick-topics";
import type { PickedTopic } from "@/features/scout/pick-topics";
import { FAILED_SOURCE_REASON_MAX, scoutRunStatsSchema } from "@/features/scout/run-stats";
import type { ScoutRunStats, ScoutRunStatsInput } from "@/features/scout/run-stats";
import { buildScoutScorePrompt, COVERED_TITLES_MAX } from "@/features/scout/score-prompt";
import { scoutScoreSchema } from "@/features/scout/score-schema";
import { ScoutRunError } from "@/features/scout/scout-run-error";
import type { DedupeStrategyId } from "@/features/scout/strategies";
import { chargeCoins, holdCoins, releaseCoins } from "@/lib/db/coins";
import { createJob, getJobUsageCoins, setJobStatus } from "@/lib/db/jobs";
import type { Job } from "@/lib/db/jobs";
import { getJobResult, getScoutBrand, setJobResult } from "@/lib/db/scout-tasks";
import type { ScoutBrand } from "@/lib/db/scout-tasks";
import { findSimilarTopics, insertTopics, listJobTopics, recentTopics, saveTopicEmbeddings } from "@/lib/db/topics";
import type { JobTopic } from "@/lib/db/topics";
import type { EmbeddingFetch } from "@/lib/embeddings/embedding-provider";
import { embedWithUsage } from "@/lib/embeddings/embed-with-usage";
import type { DedupeProvider } from "@/lib/embeddings/providers";
import { runLlmWithUsage } from "@/lib/llm/run-llm-with-usage";
import type { RunLlmInput, RunLlmResult } from "@/lib/llm/run-llm-with-usage";
import { fetchAllSources } from "@/lib/sources/fetch-all-sources";
import type { FetchAllSourcesOptions, FetchAllSourcesResult, SourceFailure } from "@/lib/sources/fetch-all-sources";
import type { FetchLike } from "@/lib/sources/fetch-text";
import type { Database } from "@/lib/supabase/database.types";
import { usdToCoins } from "@/lib/usage/cost";

// One Topic Scout run (spec 004), the logic behind the `scout-run` task and the inline Search now:
// brand → job (fixed id, idempotent) → coin hold → fetch sources → dedupe with the brand's strategy →
// Haiku scores ≤ 60 items → up to 5 topics with score ≥ 0.6 → topics + their embeddings saved →
// run stats on the job → charge the actual coins → succeeded. Any error after the hold releases it,
// marks the job failed and is rethrown (ScoutRunError = don't retry).
// Retries: an attempt that finds topics with its job id already saved doesn't save or score again;
// it only finishes the job (coin functions are idempotent per job, so nothing is charged twice).
// `client` is the service-role client; usage events go to the active usage sink, which the caller
// sets up (configureUsageSink in the task).

type DbClient = SupabaseClient<Database>;

export const SCOUT_EST_COINS = 5;
export const SCOUT_RECENT_TOPICS = 50;
export const SCOUT_SCORE_MAX_TOKENS = 1_500;

export const scoutJobInputSchema = z.object({
  brandId: z.uuid(),
  // When given, the brand must belong to this owner (else: brand not found).
  ownerId: z.uuid().optional(),
  // Fixed job id: Search now / the dispatcher pass one; the task falls back to jobIdForRun(run id).
  jobId: z.uuid(),
  // Owner's focus for this run only (006): trimmed, ≤ 300 chars, blank = none. Goes into the scoring
  // prompt, is searched as one extra Google News query and is stored in `jobs.result.focus`.
  // Search now sets it; the dispatcher never does.
  focus: focusSchema,
});

export type ScoutJobInput = z.input<typeof scoutJobInputSchema>;

export const SCOUT_STEPS = ["fetch", "dedupe", "score", "save"] as const;
export type ScoutStep = (typeof SCOUT_STEPS)[number];

type RunLlm = <T>(input: RunLlmInput<T>) => Promise<RunLlmResult<T>>;

export type ScoutJobDeps = {
  fetchSources?: (sources: Sources, options: FetchAllSourcesOptions) => Promise<FetchAllSourcesResult>;
  runLlm?: RunLlm;
  // Passed to the source fetchers / embedding clients (live mode only).
  sourceFetch?: FetchLike;
  embeddingFetch?: EmbeddingFetch;
  now?: () => Date;
  // Called after each step with its duration (the task logs it). Never gets prompts or secrets.
  onStep?: (step: ScoutStep, ms: number) => void | Promise<void>;
};

export type ScoutJobResult = {
  jobId: string;
  brandId: string;
  ownerId: string;
  // True when an earlier attempt had already saved the topics (or finished the job).
  resumed: boolean;
  topicIds: string[];
  stats: ScoutRunStats;
  // Coins charged by this attempt (0 when the job was already settled).
  coins: number;
};

const elapsed = (start: number): number => Math.round(performance.now() - start);

const sourceCount = (sources: Sources): number => sources.rss.length + sources.subreddits.length + sources.queries.length;

const providerOf = (strategy: DedupeStrategyId): DedupeProvider | null => (strategy === "basic" ? null : strategy);

const toFailedSource = (failure: SourceFailure): ScoutRunStatsInput["failedSources"][number] => ({
  kind: failure.kind,
  ref: failure.ref.slice(0, 2_000),
  reason: failure.reason.trim().slice(0, FAILED_SOURCE_REASON_MAX) || failure.code,
});

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : "unknown error");

// Stats for a job whose earlier attempt saved topics but died before writing its stats.
const resumedStats = (strategy: DedupeStrategyId, saved: number, totalMs: number, focus?: string): ScoutRunStatsInput => ({
  strategy,
  fetched: saved,
  afterBasic: saved,
  afterEmbedding: strategy === "basic" ? null : saved,
  scored: saved,
  saved,
  failedSources: [],
  ms: { fetch: 0, dedupe: 0, score: 0, save: 0, total: totalMs },
  ...(focus ? { focus } : {}),
});

type RunContext = {
  client: DbClient;
  brand: ScoutBrand;
  job: Job;
  strategy: DedupeStrategyId;
  focus: string | undefined;
  deps: ScoutJobDeps;
};

// Embeds the candidates' texts (one call) and drops a candidate that is at least the provider's
// threshold similar to a past topic of the brand or to a better candidate of this run.
const dropSimilarTopics = async (
  ctx: RunContext,
  provider: DedupeProvider,
  candidates: readonly PickedTopic[],
): Promise<{ kept: { topic: PickedTopic; embedding: number[] }[]; model: string; coins: number }> => {
  const embedded = await embedWithUsage({
    jobId: ctx.job.id,
    ownerId: ctx.brand.ownerId,
    provider,
    texts: candidates.map(topicEmbeddingText),
    fetch: ctx.deps.embeddingFetch,
  });
  const threshold = DEDUPE_THRESHOLDS[provider];
  const withVectors = candidates.flatMap((topic, index) => {
    const embedding = embedded.vectors[index];
    return embedding ? [{ topic, embedding }] : [];
  });
  const matches = await mapWithConcurrency(withVectors, SIMILAR_LOOKUP_CONCURRENCY, (candidate) =>
    findSimilarTopics(ctx.client, { brandId: ctx.brand.id, provider, embedding: candidate.embedding, threshold, limit: 1 }),
  );
  const kept: { topic: PickedTopic; embedding: number[] }[] = [];
  withVectors.forEach((candidate, index) => {
    if ((matches[index] ?? []).length > 0) return;
    if (kept.some((earlier) => cosineSimilarity(earlier.embedding, candidate.embedding) >= threshold)) return;
    kept.push(candidate);
  });
  return { kept, model: embedded.model, coins: embedded.coins };
};

const saveEmbeddingsFor = async (
  ctx: RunContext,
  provider: DedupeProvider,
  topics: readonly JobTopic[],
): Promise<void> => {
  if (topics.length === 0) return;
  const embedded = await embedWithUsage({
    jobId: ctx.job.id,
    ownerId: ctx.brand.ownerId,
    provider,
    texts: topics.map(topicEmbeddingText),
    fetch: ctx.deps.embeddingFetch,
  });
  await saveTopicEmbeddings(ctx.client, {
    provider,
    model: embedded.model,
    rows: topics.flatMap((topic, index) => {
      const embedding = embedded.vectors[index];
      return embedding ? [{ topicId: topic.id, brandId: ctx.brand.id, embedding }] : [];
    }),
  });
};

const runPipeline = async (ctx: RunContext, sources: Sources): Promise<{ topicIds: string[]; stats: ScoutRunStatsInput; coins: number }> => {
  const { client, brand, job, strategy, focus, deps } = ctx;
  const started = performance.now();
  const step = async (name: ScoutStep, ms: number) => {
    if (deps.onStep) await deps.onStep(name, ms);
  };
  let coins = 0;

  // 1. Fetch (no LLM).
  const fetchStart = performance.now();
  const fetched = await (deps.fetchSources ?? fetchAllSources)(sources, {
    languages: brand.languages,
    now: deps.now?.(),
    fetch: deps.sourceFetch,
  });
  const fetchMs = elapsed(fetchStart);
  await step("fetch", fetchMs);

  // 2. Dedupe against the brand's recent topics.
  const dedupeStart = performance.now();
  const recent = await recentTopics(client, brand.id, SCOUT_RECENT_TOPICS);
  const deduped = await dedupeItems({
    strategy,
    items: fetched.items,
    recent,
    brandId: brand.id,
    jobId: job.id,
    ownerId: brand.ownerId,
    deps: { findSimilarTopics: (input) => findSimilarTopics(client, input), fetch: deps.embeddingFetch },
  });
  coins += deduped.embedding ? usdToCoins(deduped.embedding.costUsd) : 0;
  const dedupeMs = elapsed(dedupeStart);
  await step("dedupe", dedupeMs);

  // 3. Score. Nothing left → no call (the scorer must not invent topics from an empty list).
  const scoreStart = performance.now();
  const scoring = selectScoringItems(deduped.kept.map((entry) => entry.item));
  const coveredTitles = recent.slice(0, COVERED_TITLES_MAX).map((topic) => topic.title);
  let picked: PickedTopic[] = [];
  if (scoring.length > 0) {
    const prompt = buildScoutScorePrompt({ brand, items: scoring, coveredTitles, focus });
    const scored = await (deps.runLlm ?? runLlmWithUsage)({
      jobId: job.id,
      ownerId: brand.ownerId,
      task: "scoring",
      fixture: "scout-score",
      schema: scoutScoreSchema,
      maxTokens: SCOUT_SCORE_MAX_TOKENS,
      ...prompt,
    });
    coins += scored.coins;
    // Covered = every recent title, not only the ones shown to the scorer.
    picked = pickTopics(scored.data, scoring, recent.map((topic) => topic.title));
  }
  const scoreMs = elapsed(scoreStart);
  await step("score", scoreMs);

  // 4. Save (embedding strategies: drop topics similar to past ones, store the vectors).
  const saveStart = performance.now();
  const provider = providerOf(strategy);
  let topicIds: string[] = [];
  if (picked.length > 0) {
    if (provider) {
      const similar = await dropSimilarTopics(ctx, provider, picked);
      coins += similar.coins;
      topicIds = await insertTopics(client, { jobId: job.id, brandId: brand.id, topics: similar.kept.map((entry) => entry.topic) });
      await saveTopicEmbeddings(client, {
        provider,
        model: similar.model,
        rows: similar.kept.flatMap((entry, index) => {
          const topicId = topicIds[index];
          return topicId ? [{ topicId, brandId: brand.id, embedding: entry.embedding }] : [];
        }),
      });
    } else {
      topicIds = await insertTopics(client, { jobId: job.id, brandId: brand.id, topics: picked });
    }
  }
  const saveMs = elapsed(saveStart);
  await step("save", saveMs);

  const stats: ScoutRunStatsInput = {
    strategy,
    fetched: fetched.items.length,
    afterBasic: deduped.stats.afterBasic,
    afterEmbedding: deduped.stats.afterEmbedding,
    scored: scoring.length,
    saved: topicIds.length,
    failedSources: fetched.failures.slice(0, 100).map(toFailedSource),
    ms: { fetch: fetchMs, dedupe: dedupeMs, score: scoreMs, save: saveMs, total: elapsed(started) },
    ...(focus ? { focus } : {}),
  };
  await setJobResult(client, job.id, stats);
  return { topicIds, stats, coins };
};

// An earlier attempt got past saving: keep its topics, make sure their embeddings exist, write stats
// if missing and settle the hold with what the job's usage events add up to.
const finishResumed = async (ctx: RunContext, topics: readonly JobTopic[]): Promise<{ stats: ScoutRunStatsInput; coins: number }> => {
  const started = performance.now();
  const provider = providerOf(ctx.strategy);
  if (provider) await saveEmbeddingsFor(ctx, provider, topics);
  const stored = await getJobResult(ctx.client, ctx.job.id);
  const stats = stored ?? resumedStats(ctx.strategy, topics.length, elapsed(started), ctx.focus);
  if (!stored) await setJobResult(ctx.client, ctx.job.id, stats);
  return { stats, coins: await getJobUsageCoins(ctx.client, ctx.job.id) };
};

const markFailed = async (client: DbClient, jobId: string, message: string): Promise<void> => {
  // Best effort: the original error is what the caller (and the task's retry) must see.
  await setJobStatus(client, jobId, "failed", message).catch(() => undefined);
};

export const runScoutJob = async (input: ScoutJobInput, client: DbClient, deps: ScoutJobDeps = {}): Promise<ScoutJobResult> => {
  const { brandId, ownerId, jobId, focus } = scoutJobInputSchema.parse(input);

  const brand = await getScoutBrand(client, brandId);
  if (!brand || (ownerId && brand.ownerId !== ownerId)) {
    if (ownerId) {
      // Record the failed run for the owner who asked (no brand link: the brand isn't theirs / gone).
      await createJob(client, { id: jobId, ownerId, kind: "scout", estCoins: SCOUT_EST_COINS })
        .then(() => markFailed(client, jobId, "brand not found"))
        .catch(() => undefined);
    }
    throw new ScoutRunError("brand_not_found", "brand not found");
  }

  const job = await createJob(client, {
    id: jobId,
    ownerId: brand.ownerId,
    brandId: brand.id,
    kind: "scout",
    estCoins: SCOUT_EST_COINS,
  });
  if (job.kind !== "scout" || job.brand_id !== brand.id) {
    throw new ScoutRunError("job_mismatch", "job id belongs to another run");
  }

  const strategy = brand.schedule?.dedupe ?? "basic";
  const ctx: RunContext = { client, brand, job, strategy, focus, deps };
  const base = { jobId, brandId: brand.id, ownerId: brand.ownerId };

  // Already finished (e.g. the same job id triggered twice): nothing to do.
  if (job.status === "succeeded") {
    const topics = await listJobTopics(client, jobId);
    const stats = (await getJobResult(client, jobId)) ?? scoutRunStatsSchema.parse(resumedStats(strategy, topics.length, 0, focus));
    return { ...base, resumed: true, topicIds: topics.map((topic) => topic.id), stats, coins: 0 };
  }

  await setJobStatus(client, jobId, "running");

  // The focus query counts as a source: a focus run of a brand without saved sources is allowed.
  const sources = withFocusQuery(brand.schedule?.sources ?? EMPTY_SOURCES, focus);
  if (sourceCount(sources) === 0) {
    await markFailed(client, jobId, "no sources");
    throw new ScoutRunError("no_sources", "no sources");
  }

  const hold = await holdCoins(client, { ownerId: brand.ownerId, jobId, coins: SCOUT_EST_COINS }).catch(async (error: unknown) => {
    await markFailed(client, jobId, errorMessage(error));
    throw error;
  });
  if (!hold.ok) {
    await markFailed(client, jobId, "insufficient_coins");
    throw new ScoutRunError("insufficient_coins", "insufficient_coins");
  }

  try {
    const existing = await listJobTopics(client, jobId);
    const resumed = existing.length > 0;
    const run = resumed
      ? { topicIds: existing.map((topic) => topic.id), ...(await finishResumed(ctx, existing)) }
      : await runPipeline(ctx, sources);
    const charged = await chargeCoins(client, { jobId, coins: run.coins });
    await setJobStatus(client, jobId, "succeeded");
    return {
      ...base,
      resumed,
      topicIds: run.topicIds,
      stats: scoutRunStatsSchema.parse(run.stats),
      coins: charged.settled ? run.coins : 0,
    };
  } catch (error) {
    await releaseCoins(client, jobId).catch(() => undefined);
    await markFailed(client, jobId, errorMessage(error));
    throw error;
  }
};
