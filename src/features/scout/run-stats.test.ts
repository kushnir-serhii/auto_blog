import { describe, expect, it } from "vitest";
import { readScoutRunStats, scoutRunStatsSchema } from "@/features/scout/run-stats";
import type { ScoutRunStatsInput } from "@/features/scout/run-stats";
import { DEDUPE_STRATEGY_IDS } from "@/features/scout/strategies";
import { DEDUPE_PROVIDERS, EMBEDDING_DIMENSIONS, isDedupeProvider } from "@/lib/embeddings/providers";

const stats: ScoutRunStatsInput = {
  strategy: "voyage",
  fetched: 38,
  afterBasic: 31,
  afterEmbedding: 24,
  scored: 24,
  saved: 4,
  failedSources: [{ kind: "subreddits", ref: "Anxiety", reason: "HTTP 403" }],
  ms: { fetch: 2_100, dedupe: 400, score: 5_200, save: 90, total: 7_900 },
};

describe("scout run stats", () => {
  it("accepts a full run", () => {
    expect(scoutRunStatsSchema.parse(stats)).toEqual(stats);
  });

  it("needs afterEmbedding null exactly for the basic strategy", () => {
    expect(scoutRunStatsSchema.safeParse({ ...stats, strategy: "basic", afterEmbedding: null }).success).toBe(true);
    expect(scoutRunStatsSchema.safeParse({ ...stats, strategy: "basic" }).success).toBe(false);
    expect(scoutRunStatsSchema.safeParse({ ...stats, afterEmbedding: null }).success).toBe(false);
  });

  it("rejects counts that don't add up, negatives, fractions and unknown values", () => {
    expect(scoutRunStatsSchema.safeParse({ ...stats, afterBasic: 40 }).success).toBe(false);
    expect(scoutRunStatsSchema.safeParse({ ...stats, afterEmbedding: 32 }).success).toBe(false);
    expect(scoutRunStatsSchema.safeParse({ ...stats, saved: 25 }).success).toBe(false);
    expect(scoutRunStatsSchema.safeParse({ ...stats, fetched: -1 }).success).toBe(false);
    expect(scoutRunStatsSchema.safeParse({ ...stats, ms: { ...stats.ms, total: 1.5 } }).success).toBe(false);
    expect(scoutRunStatsSchema.safeParse({ ...stats, strategy: "openai" }).success).toBe(false);
    expect(
      scoutRunStatsSchema.safeParse({ ...stats, failedSources: [{ kind: "x", ref: "a", reason: "b" }] }).success,
    ).toBe(false);
  });

  it("reads stored values leniently", () => {
    expect(readScoutRunStats(stats)).toEqual(stats);
    expect(readScoutRunStats(null)).toBeNull();
    expect(readScoutRunStats({ strategy: "voyage" })).toBeNull();
    expect(readScoutRunStats("garbage")).toBeNull();
  });

  it("accepts an optional focus of at most 300 characters; old results without one still read", () => {
    expect(scoutRunStatsSchema.parse({ ...stats, focus: "sleep and screens" }).focus).toBe("sleep and screens");
    expect(readScoutRunStats({ ...stats, focus: "sleep and screens" })?.focus).toBe("sleep and screens");
    expect(readScoutRunStats(stats)?.focus).toBeUndefined();
    expect(scoutRunStatsSchema.safeParse({ ...stats, focus: "x".repeat(301) }).success).toBe(false);
    expect(scoutRunStatsSchema.safeParse({ ...stats, focus: "   " }).success).toBe(false);
  });
});

describe("dedupe providers", () => {
  it("lists the strategies and dimensions the migration checks", () => {
    expect(DEDUPE_STRATEGY_IDS).toEqual(["basic", "voyage", "supabase_gte"]);
    expect(DEDUPE_PROVIDERS).toEqual(["voyage", "supabase_gte"]);
    expect(EMBEDDING_DIMENSIONS).toEqual({ voyage: 512, supabase_gte: 384 });
    expect(isDedupeProvider("voyage")).toBe(true);
    expect(isDedupeProvider("basic")).toBe(false);
  });
});
