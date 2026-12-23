import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEDUPE_PAIR_KINDS, DEDUPE_PAIR_LANGS, parseDedupeDataset } from "@/features/scout/dedupe/eval/dedupe-dataset";
import type { DedupePair } from "@/features/scout/dedupe/eval/dedupe-dataset";
import { confusionOf, evalMetrics, kindRates, metricsOf } from "@/features/scout/dedupe/eval/eval-metrics";
import type { EvalPrediction } from "@/features/scout/dedupe/eval/eval-metrics";
import { datasetSummary, formatEvalMarkdown, formatEvalTable } from "@/features/scout/dedupe/eval/format-eval-report";
import { isBasicDuplicate, liveRunBlocker, runStrategyEval } from "@/features/scout/dedupe/eval/run-dedupe-eval";
import { bestThreshold, predictAt, SWEEP_THRESHOLDS, sweepThresholds } from "@/features/scout/dedupe/eval/threshold-sweep";
import type { ScoredPair } from "@/features/scout/dedupe/eval/threshold-sweep";
import { DEDUPE_THRESHOLDS } from "@/features/scout/dedupe/dedupe-thresholds";
import { DEDUPE_STRATEGY_IDS } from "@/features/scout/strategies";
import { embeddingCostUsd } from "@/lib/usage/cost";

// Dedupe eval (spec 004 slice 8): metrics math, threshold sweep, the real dataset file, and a
// fixture run of every strategy with fake keys set and a fetch that throws (no network).

const DATASET_PATH = new URL("../../../../../evals/dedupe/dataset.json", import.meta.url);
const loadDataset = () => parseDedupeDataset(JSON.parse(readFileSync(DATASET_PATH, "utf8")));

const prediction = (label: EvalPrediction["label"], predictedDuplicate: boolean, kind?: EvalPrediction["kind"]): EvalPrediction => ({
  label,
  kind: kind ?? (label === "duplicate" ? "same_story_reworded" : "unrelated"),
  predictedDuplicate,
});

describe("eval metrics", () => {
  // 3 TP, 1 FP, 2 FN, 4 TN.
  const hand: EvalPrediction[] = [
    prediction("duplicate", true),
    prediction("duplicate", true),
    prediction("duplicate", true),
    prediction("duplicate", false),
    prediction("duplicate", false),
    prediction("distinct", true),
    prediction("distinct", false),
    prediction("distinct", false),
    prediction("distinct", false),
    prediction("distinct", false),
  ];

  it("counts the confusion matrix and derives precision, recall, F1 and accuracy", () => {
    expect(confusionOf(hand)).toEqual({ tp: 3, fp: 1, fn: 2, tn: 4 });
    const metrics = evalMetrics(hand);
    expect(metrics.precision).toBeCloseTo(0.75);
    expect(metrics.recall).toBeCloseTo(0.6);
    expect(metrics.f1).toBeCloseTo((2 * 0.75 * 0.6) / 1.35);
    expect(metrics.accuracy).toBeCloseTo(0.7);
  });

  it("returns 0 instead of NaN when there are no predicted or no real duplicates", () => {
    expect(metricsOf({ tp: 0, fp: 0, fn: 3, tn: 2 })).toMatchObject({ precision: 0, recall: 0, f1: 0, accuracy: 0.4 });
    expect(metricsOf({ tp: 0, fp: 0, fn: 0, tn: 0 })).toMatchObject({ precision: 0, recall: 0, f1: 0, accuracy: 0 });
  });

  it("reports recall for duplicate kinds and the false-positive rate for distinct kinds", () => {
    const rates = kindRates([
      prediction("duplicate", true, "same_url_variant"),
      prediction("duplicate", false, "same_url_variant"),
      prediction("distinct", true, "same_topic_different_story"),
      prediction("distinct", false, "same_topic_different_story"),
      prediction("distinct", false, "same_topic_different_story"),
      prediction("distinct", false, "same_topic_different_story"),
    ]);
    expect(rates.same_url_variant).toEqual({ measure: "recall", total: 2, predictedDuplicate: 1, rate: 0.5 });
    expect(rates.same_topic_different_story).toEqual({ measure: "false_positive_rate", total: 4, predictedDuplicate: 1, rate: 0.25 });
    expect(rates.unrelated).toEqual({ measure: "false_positive_rate", total: 0, predictedDuplicate: 0, rate: 0 });
  });
});

describe("threshold sweep", () => {
  const scored = (label: ScoredPair["label"], similarity: number, basicDuplicate = false): ScoredPair => ({
    label,
    kind: label === "duplicate" ? "same_story_reworded" : "same_topic_different_story",
    basicDuplicate,
    similarity,
  });

  it("sweeps 0.70–0.95 in steps of 0.01 without float drift", () => {
    expect(SWEEP_THRESHOLDS).toHaveLength(26);
    expect(SWEEP_THRESHOLDS[0]).toBe(0.7);
    expect(SWEEP_THRESHOLDS[13]).toBe(0.83);
    expect(SWEEP_THRESHOLDS.at(-1)).toBe(0.95);
  });

  it("counts a basic match as a duplicate at any threshold and compares similarity with ≥", () => {
    const predictions = predictAt([scored("duplicate", 0.1, true), scored("duplicate", 0.8), scored("distinct", 0.79)], 0.8);
    expect(predictions.map((row) => row.predictedDuplicate)).toEqual([true, true, false]);
  });

  it("picks the threshold with the best F1", () => {
    // Duplicates at 0.92 / 0.86, distinct at 0.84 / 0.75: every threshold in (0.84, 0.86] separates them.
    const pairs = [scored("duplicate", 0.92), scored("duplicate", 0.86), scored("distinct", 0.84), scored("distinct", 0.75)];
    const best = bestThreshold(sweepThresholds(pairs));
    expect(best?.metrics.f1).toBe(1);
    // Ties on F1 and precision (0.85 and 0.86) go to the higher threshold.
    expect(best?.threshold).toBe(0.86);
  });

  it("breaks an F1 tie by higher precision", () => {
    // At 0.80: TP 2, FP 2, FN 0 → P 0.5, R 1, F1 0.667. At 0.90: TP 1, FP 0, FN 1 → P 1, R 0.5, F1 0.667.
    const pairs = [scored("duplicate", 0.95), scored("duplicate", 0.85), scored("distinct", 0.82), scored("distinct", 0.81)];
    const best = bestThreshold(sweepThresholds(pairs, [0.8, 0.9]));
    expect(best?.threshold).toBe(0.9);
    expect(best?.metrics.precision).toBe(1);
  });

  it("returns null for an empty sweep", () => {
    expect(bestThreshold([])).toBeNull();
  });
});

describe("dataset", () => {
  it("parses evals/dedupe/dataset.json with every kind, both languages and both niches", () => {
    const dataset = loadDataset();
    expect(dataset.pairs.length).toBeGreaterThanOrEqual(75);
    const summary = datasetSummary(dataset.pairs);
    for (const kind of DEDUPE_PAIR_KINDS) expect(summary.byKind[kind]).toBeGreaterThan(0);
    for (const lang of DEDUPE_PAIR_LANGS) expect(summary.byLang[lang]).toBeGreaterThan(0);
    expect(new Set(dataset.pairs.map((pair) => pair.niche))).toEqual(new Set(["wellness", "freelance"]));
  });

  it("rejects a pair whose label contradicts its kind, unknown fields and repeated ids", () => {
    const pair = { id: "p-1", a: { title: "A" }, b: { title: "B" }, label: "duplicate", kind: "unrelated", lang: "en", niche: "wellness" };
    expect(() => parseDedupeDataset({ version: 1, pairs: [pair] })).toThrow(/label does not match kind/);
    const valid = { ...pair, label: "distinct" };
    expect(() => parseDedupeDataset({ version: 1, pairs: [{ ...valid, extra: true }] })).toThrow(/Invalid dedupe dataset/);
    expect(() => parseDedupeDataset({ version: 1, pairs: [valid, valid] })).toThrow(/duplicate id p-1/);
  });

  it("the basic check catches every URL variant in the set", () => {
    const urlPairs = loadDataset().pairs.filter((pair) => pair.kind === "same_url_variant");
    expect(urlPairs.every(isBasicDuplicate)).toBe(true);
  });
});

describe("fixture run", () => {
  const fetchMock = vi.fn(() => {
    throw new Error("network is off in tests");
  });

  beforeEach(() => {
    // Keys set on purpose: without --live the providers must still use fixture vectors.
    vi.stubEnv("VOYAGE_API_KEY", "test-voyage-key");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:55321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "test-anon-key");
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    fetchMock.mockClear();
  });

  it("returns a result for all three strategies with no network", async () => {
    const pairs: DedupePair[] = loadDataset().pairs;
    const results = [];
    for (const strategy of DEDUPE_STRATEGY_IDS) results.push(await runStrategyEval({ strategy, pairs, live: false }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(results.map((result) => result.strategy)).toEqual(["basic", "voyage", "supabase_gte"]);

    const [basic, voyage, gte] = results;
    expect(basic?.points).toHaveLength(1);
    expect(basic?.mode).toBeNull();
    for (const result of [voyage, gte]) {
      expect(result?.mode).toBe("fixture");
      expect(result?.sweep).toHaveLength(SWEEP_THRESHOLDS.length);
      expect(result?.points.map((point) => point.role)).toEqual(["current", "best"]);
      expect(result?.bestThreshold).not.toBeNull();
      expect(result?.tokens).toBeGreaterThan(0);
    }
    expect(voyage?.points[0]?.threshold).toBe(DEDUPE_THRESHOLDS.voyage);
    expect(gte?.points[0]?.threshold).toBe(DEDUPE_THRESHOLDS.supabase_gte);
    expect(voyage?.costUsd).toBe(embeddingCostUsd({ model: "voyage-3.5-lite", tokens: voyage?.tokens ?? 0 }));
    expect(gte?.costUsd).toBe(0);
    // Embedding strategies run basic first, so they never do worse than basic on recall.
    expect(voyage?.points[1]?.metrics.recall ?? 0).toBeGreaterThanOrEqual(basic?.points[0]?.metrics.recall ?? 1);

    const report = { createdAt: "2026-12-23T12:00:00.000Z", live: false, dataset: datasetSummary(pairs), results };
    expect(formatEvalTable(report)).toMatch(/supabase_gte\s+fixture\s+0\.90 current/);
    expect(formatEvalMarkdown(report)).toContain("### Sweep: voyage (voyage-3.5-lite)");
  });

  it("reports at a requested threshold instead of the best one", async () => {
    const result = await runStrategyEval({ strategy: "voyage", pairs: loadDataset().pairs, live: false, threshold: 0.8 });
    expect(result.points.map((point) => [point.role, point.threshold])).toEqual([
      ["current", DEDUPE_THRESHOLDS.voyage],
      ["requested", 0.8],
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("live guard", () => {
  it("refuses an embedding strategy whose env is missing", () => {
    expect(liveRunBlocker("basic", { voyageKey: false, supabase: false })).toBeNull();
    expect(liveRunBlocker("voyage", { voyageKey: false, supabase: true })).toMatch(/VOYAGE_API_KEY/);
    expect(liveRunBlocker("supabase_gte", { voyageKey: true, supabase: false })).toMatch(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(liveRunBlocker("supabase_gte", { voyageKey: false, supabase: true })).toBeNull();
  });
});
