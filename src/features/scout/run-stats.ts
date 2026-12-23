import { z } from "zod";
import { SOURCE_KINDS } from "@/features/brands/schemas";
import { FOCUS_MAX } from "@/features/scout/focus";
import { DEDUPE_STRATEGY_IDS } from "@/features/scout/strategies";

// Stats of one scout run, stored in `jobs.result` (004). Written by the task (strict parse before the
// write); read by the brand page's "last run" line (lenient: an invalid value reads as null).

const count = z.number().int().min(0);
const ms = z.number().int().min(0);

export const FAILED_SOURCE_REASON_MAX = 500;

export const failedSourceSchema = z.object({
  kind: z.enum(SOURCE_KINDS),
  ref: z.string().trim().min(1).max(2_000),
  reason: z.string().trim().min(1).max(FAILED_SOURCE_REASON_MAX),
});

export const scoutRunStatsSchema = z
  .object({
    strategy: z.enum(DEDUPE_STRATEGY_IDS),
    // Items returned by the sources (after the per-source caps).
    fetched: count,
    // Left after the link / title check.
    afterBasic: count,
    // Left after the embedding check; null for the `basic` strategy.
    afterEmbedding: count.nullable(),
    // Sent to the scorer.
    scored: count,
    // Saved as topics.
    saved: count,
    failedSources: z.array(failedSourceSchema).max(100),
    ms: z.object({ fetch: ms, dedupe: ms, score: ms, save: ms, total: ms }),
    // The owner's focus for this run (006); absent for scheduled runs and runs stored before 006.
    focus: z.string().trim().min(1).max(FOCUS_MAX).optional(),
  })
  .refine((stats) => (stats.strategy === "basic") === (stats.afterEmbedding === null), {
    path: ["afterEmbedding"],
    message: "afterEmbedding is null exactly for the basic strategy",
  })
  .refine((stats) => stats.afterBasic <= stats.fetched, { path: ["afterBasic"], message: "more than fetched" })
  .refine((stats) => stats.afterEmbedding === null || stats.afterEmbedding <= stats.afterBasic, {
    path: ["afterEmbedding"],
    message: "more than afterBasic",
  })
  .refine((stats) => stats.saved <= stats.scored, { path: ["saved"], message: "more than scored" });

export type ScoutRunStats = z.output<typeof scoutRunStatsSchema>;
export type ScoutRunStatsInput = z.input<typeof scoutRunStatsSchema>;

// Lenient read of a stored `jobs.result`: null when it's missing or doesn't match.
export const readScoutRunStats = (value: unknown): ScoutRunStats | null => {
  const parsed = scoutRunStatsSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};
