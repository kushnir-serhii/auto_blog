import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { BRAND_LANGUAGES } from "@/features/brands/schemas";
import type { BrandLanguage } from "@/features/brands/schemas";
import { blogArticleOutputSchema, checkBlogArticle, describeIssues } from "@/features/blog/blog-content";
import type { ArticleCheck } from "@/features/blog/blog-content";
import { BLOG_MESSAGES } from "@/features/blog/blog-draft-state";
import { blogNoteSchema, buildBlogPrompt, buildBlogRepairPrompt } from "@/features/blog/blog-prompt";
import type { BlogPrompt } from "@/features/blog/blog-prompt";
import { BlogWriteError } from "@/features/blog/blog-write-error";
import { readBlogWriterConfig } from "@/features/blog/config";
import { draftContentSchema } from "@/features/blog/draft-schema";
import type { DraftContent, DraftIntent, StoredDraftContent } from "@/features/blog/draft-schema";
import { chargeCoins, holdCoins, releaseCoins } from "@/lib/db/coins";
import { failDraft, finishDraft, getDraftWriteContext, revertDraft } from "@/lib/db/drafts-tasks";
import type { DraftWriteContext } from "@/lib/db/drafts-tasks";
import { createJob, getJobUsageCoins, setJobStatus } from "@/lib/db/jobs";
import { LlmOutputError } from "@/lib/llm/client";
import type { LlmMode } from "@/lib/llm/client";
import { failedCallCoins, runLlmWithUsage } from "@/lib/llm/run-llm-with-usage";
import type { RunLlmInput, RunLlmResult } from "@/lib/llm/run-llm-with-usage";
import type { Database } from "@/lib/supabase/database.types";

// One blog write (007), the logic behind the `blog-write` task and the inline dev path:
// draft (generating, with this job id) → job (fixed id, idempotent) → module on? → hold 30 coins →
// Sonnet writes the article as JSON → cleanup + strict draft schema (one repair call on any problem)
// → draft pending_review (topic used) → charge the actual coins (the hold's rest goes back) → job
// succeeded. Any failure after the job starts: hold released, job failed, BlogWriteError thrown (the
// task doesn't retry: the owner retries with Regenerate), and the draft
// - goes back to pending_review with its previous article untouched and `error` = the readable
//   failure, when it already had a complete article (a regenerate of a pending_review draft); the
//   topic stays used;
// - else (a first write, or a regenerate of a failed draft, which never has an article) ends failed
//   with the readable error and the topic back to its status before the draft. Errors before that (DB reads) are thrown as they are, so the
// task retries them.
// Retries of one job id: a finished draft only settles the job (coin functions are idempotent per
// job); a failed one only closes the job; a draft that moved on to a newer job is left alone.
// `client` is the service-role client; usage events go to the active usage sink, which the caller
// sets up (configureUsageSink in the task, SupabaseUsageSink on the inline path).

type DbClient = SupabaseClient<Database>;

// docs/coins-and-costs.md → Blog article: ~20 coins; the hold covers a 2,400-word guide.
export const BLOG_EST_COINS = 20;
export const BLOG_HOLD_COINS = 30;
// A 2,400-word guide + 5 FAQ as JSON is ~4–5k tokens in English, more in Ukrainian.
export const BLOG_MAX_TOKENS = 8_000;
// Long replies take minutes; the default 60 s client timeout is too short.
export const BLOG_LLM_TIMEOUT_MS = 240_000;
// Fixture titles are cut so the filled-in fixture always passes the draft schema.
const FIXTURE_TITLE_MAX = 100;

export const blogWriteInputSchema = z.object({
  draftId: z.uuid(),
  // The draft's current write job (drafts.job_id); a run for an older job is refused.
  jobId: z.uuid(),
  // Regenerate note (untrusted owner text, ≤ 500 chars, blank = none).
  note: blogNoteSchema,
});

export type BlogWriteInput = z.input<typeof blogWriteInputSchema>;

type RunLlm = <T>(input: RunLlmInput<T>) => Promise<RunLlmResult<T>>;

export type BlogWriteDeps = {
  runLlm?: RunLlm;
};

export type BlogWriteResult = {
  draftId: string;
  jobId: string;
  ownerId: string;
  // True when an earlier attempt of this job had already finished the draft.
  resumed: boolean;
  // A repair call was needed (two LLM calls).
  repaired: boolean;
  intent: DraftIntent | null;
  wordCount: number | null;
  // Coins charged by this attempt (0 when the job was already settled).
  coins: number;
};

const errorMessage = (error: unknown): string => (error instanceof Error ? `${error.name}: ${error.message}` : "unknown error");

const languageSchema = z.enum(BRAND_LANGUAGES);

// The module config's language, else the brand's first one.
export const articleLanguage = (configLanguage: BrandLanguage | undefined, brandLanguages: readonly string[]): BrandLanguage => {
  if (configLanguage) return configLanguage;
  for (const value of brandLanguages) {
    const parsed = languageSchema.safeParse(value);
    if (parsed.success) return parsed.data;
  }
  return "en";
};

const clipWords = (value: string, max: number): string => {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return (space > max / 2 ? cut.slice(0, space) : cut).trimEnd();
};

// Fixture mode only: what fills the blog-article fixture (Markdown-safe link text and URL).
export const blogFixtureVars = (topic: DraftWriteContext["topic"]): Record<string, string> => {
  const source = topic.sources[0];
  return {
    topicTitle: clipWords(topic.title, FIXTURE_TITLE_MAX) || "A practical article",
    topicAngle: clipWords(topic.angle ?? "", 500) || "A practical look at this topic.",
    sourceTitle: clipWords((source?.title ?? "a recent article").replace(/[[\]]/g, ""), 200) || "a recent article",
    sourceUrl: (source?.url ?? "https://example.com/").replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/\s/g, "%20"),
  };
};

const outputErrorProblems = (error: LlmOutputError): string[] => {
  switch (error.kind) {
    case "no_text":
      return ["The reply had no text."];
    case "invalid_json":
      return ["The reply wasn't valid JSON (it may have been cut off: keep the body within its word range)."];
    case "schema_mismatch":
      return describeIssues(error.issues);
    default: {
      const unreachable: never = error.kind;
      return unreachable;
    }
  }
};

const isTimeout = (error: unknown): boolean =>
  error instanceof Error && (error.name === "APIConnectionTimeoutError" || /timed? ?out/i.test(error.message));

// A thrown error → the text the owner sees on the draft.
export const readableWriteError = (error: unknown): string => {
  if (error instanceof BlogWriteError) return error.readable;
  if (isTimeout(error)) return BLOG_MESSAGES.timeout;
  return BLOG_MESSAGES.failed;
};

type Attempt = { check: ArticleCheck | { ok: false; problems: string[]; candidate: null }; mode: LlmMode };

type Generated = { content: DraftContent; coins: number; repaired: boolean };

const generateArticle = async (
  context: DraftWriteContext,
  jobId: string,
  prompt: BlogPrompt,
  runLlm: RunLlm,
): Promise<Generated> => {
  let coins = 0;
  const fixtureVars = blogFixtureVars(context.topic);
  const attempt = async (input: BlogPrompt): Promise<Attempt> => {
    try {
      const result = await runLlm({
        jobId,
        ownerId: context.draft.ownerId,
        task: "article",
        fixture: "blog-article",
        fixtureVars,
        schema: blogArticleOutputSchema,
        maxTokens: BLOG_MAX_TOKENS,
        timeoutMs: BLOG_LLM_TIMEOUT_MS,
        ...input,
      });
      coins += result.coins;
      return { check: checkBlogArticle(result.data), mode: result.mode };
    } catch (error) {
      if (!(error instanceof LlmOutputError)) throw error;
      coins += failedCallCoins(error);
      return { check: { ok: false, problems: outputErrorProblems(error), candidate: null }, mode: error.mode };
    }
  };

  const first = await attempt(prompt);
  if (first.check.ok) return { content: first.check.content, coins, repaired: false };

  const second = await attempt(buildBlogRepairPrompt(prompt, first.check.problems, first.check.candidate));
  if (second.check.ok) return { content: second.check.content, coins, repaired: true };

  throw new BlogWriteError(
    "invalid_output",
    `invalid article after one repair (${second.mode}): ${second.check.problems.slice(0, 3).join("; ")}`,
    BLOG_MESSAGES.invalidOutput,
  );
};

// A complete article from before this write (kept while regenerating), i.e. a regenerate failure
// can fall back to it.
export const hasPreviousArticle = (content: StoredDraftContent): boolean =>
  draftContentSchema.safeParse({ ...content, quizCta: content.quizCta ?? undefined }).success;

const markJobFailed = async (client: DbClient, jobId: string, message: string): Promise<void> => {
  // Best effort: the original error is what the caller must see.
  await setJobStatus(client, jobId, "failed", message).catch(() => undefined);
};

// A finished draft whose job wasn't closed (the attempt died after finishDraft): charge what the job's
// usage events add up to and close it.
const settleFinished = async (client: DbClient, jobId: string): Promise<number> => {
  const coins = await getJobUsageCoins(client, jobId);
  const charged = await chargeCoins(client, { jobId, coins }).catch(() => ({ settled: false }));
  await setJobStatus(client, jobId, "succeeded");
  return charged.settled ? coins : 0;
};

export const writeBlogDraft = async (
  input: BlogWriteInput,
  client: DbClient,
  deps: BlogWriteDeps = {},
): Promise<BlogWriteResult> => {
  const { draftId, jobId, note } = blogWriteInputSchema.parse(input);

  const context = await getDraftWriteContext(client, draftId);
  if (!context) throw new BlogWriteError("draft_not_found", "draft not found", BLOG_MESSAGES.draftNotFound);
  const { draft } = context;

  const job = await createJob(client, {
    id: jobId,
    ownerId: draft.ownerId,
    brandId: draft.brandId,
    kind: "write",
    refId: draft.id,
    estCoins: BLOG_EST_COINS,
  });
  if (job.kind !== "write" || job.ref_id !== draft.id) {
    throw new BlogWriteError("job_mismatch", "job id belongs to another run", BLOG_MESSAGES.failed);
  }

  const base = { draftId, jobId, ownerId: draft.ownerId };
  const finished = (coins: number, resumed: boolean, repaired: boolean, content: { intent: DraftIntent | null; wordCount: number | null }) => ({
    ...base,
    resumed,
    repaired,
    intent: content.intent,
    wordCount: content.wordCount,
    coins,
  });

  // Regenerate started a newer job on this draft: this one has nothing left to do.
  if (draft.jobId !== jobId) {
    if (job.status !== "succeeded" && job.status !== "failed") {
      await releaseCoins(client, jobId).catch(() => undefined);
      await markJobFailed(client, jobId, "superseded by a newer write job");
    }
    throw new BlogWriteError("superseded", "superseded by a newer write job", BLOG_MESSAGES.superseded);
  }

  if (draft.status === "failed") {
    if (job.status !== "failed") {
      await releaseCoins(client, jobId).catch(() => undefined);
      await markJobFailed(client, jobId, draft.error ?? "draft failed");
    }
    throw new BlogWriteError("already_failed", "draft already failed", draft.error ?? BLOG_MESSAGES.failed);
  }

  // Finished by an earlier attempt (pending_review, or the owner moved it on already).
  if (draft.status !== "generating") {
    const coins = job.status === "succeeded" ? 0 : await settleFinished(client, jobId);
    return finished(coins, true, false, draft.content);
  }

  await setJobStatus(client, jobId, "running");

  const keepPrevious = hasPreviousArticle(draft.content);
  const fail = async (technical: string, readable: string): Promise<void> => {
    if (keepPrevious) await revertDraft(client, draftId, readable).catch(() => undefined);
    else await failDraft(client, draftId, readable).catch(() => undefined);
    await releaseCoins(client, jobId).catch(() => undefined);
    await markJobFailed(client, jobId, technical);
  };

  if (!context.blogWriter.enabled) {
    await fail("module_off", BLOG_MESSAGES.moduleOff);
    throw new BlogWriteError("module_off", "blog_writer module is off", BLOG_MESSAGES.moduleOff);
  }

  let held: Awaited<ReturnType<typeof holdCoins>>;
  try {
    held = await holdCoins(client, { ownerId: draft.ownerId, jobId, coins: BLOG_HOLD_COINS });
  } catch (error) {
    await fail(errorMessage(error), BLOG_MESSAGES.failed);
    throw new BlogWriteError("generation_failed", errorMessage(error), BLOG_MESSAGES.failed);
  }
  if (!held.ok) {
    await fail("insufficient_coins", BLOG_MESSAGES.noCoins);
    throw new BlogWriteError("insufficient_coins", "insufficient_coins", BLOG_MESSAGES.noCoins);
  }

  try {
    const { config } = readBlogWriterConfig(context.blogWriter.config);
    const prompt = buildBlogPrompt({
      brand: context.brand,
      language: articleLanguage(config.language, context.brand.languages),
      topic: context.topic,
      note,
    });
    const generated = await generateArticle(context, jobId, prompt, deps.runLlm ?? runLlmWithUsage);
    await finishDraft(client, draftId, generated.content);
    const charged = await chargeCoins(client, { jobId, coins: generated.coins });
    await setJobStatus(client, jobId, "succeeded");
    return finished(charged.settled ? generated.coins : 0, false, generated.repaired, generated.content);
  } catch (error) {
    const readable = readableWriteError(error);
    await fail(errorMessage(error), readable);
    if (error instanceof BlogWriteError) throw error;
    throw new BlogWriteError("generation_failed", errorMessage(error), readable);
  }
};
