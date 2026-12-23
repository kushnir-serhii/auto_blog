import { evalMetrics, kindRates } from "@/features/scout/dedupe/eval/eval-metrics";
import type { EvalMetrics, EvalPrediction, KindRates } from "@/features/scout/dedupe/eval/eval-metrics";
import type { DedupePairKind, DedupePairLabel } from "@/features/scout/dedupe/eval/dedupe-dataset";

// Threshold sweep of the embedding strategies: a pair is a duplicate when the basic check matches
// or its cosine similarity is at or above the threshold (same rule as dedupe-items.ts). Pure.

// 0.70, 0.71, … 0.95 — built from integers so there is no float drift.
export const SWEEP_THRESHOLDS: readonly number[] = Array.from({ length: 26 }, (_, step) => (70 + step) / 100);

const EPSILON = 1e-12;

export type ScoredPair = {
  label: DedupePairLabel;
  kind: DedupePairKind;
  basicDuplicate: boolean;
  similarity: number;
};

export type ThresholdPoint = { threshold: number; metrics: EvalMetrics; perKind: KindRates };

export const predictAt = (pairs: readonly ScoredPair[], threshold: number): EvalPrediction[] =>
  pairs.map(({ label, kind, basicDuplicate, similarity }) => ({
    label,
    kind,
    predictedDuplicate: basicDuplicate || similarity >= threshold,
  }));

export const pointAt = (pairs: readonly ScoredPair[], threshold: number): ThresholdPoint => {
  const predictions = predictAt(pairs, threshold);
  return { threshold, metrics: evalMetrics(predictions), perKind: kindRates(predictions) };
};

export const sweepThresholds = (
  pairs: readonly ScoredPair[],
  thresholds: readonly number[] = SWEEP_THRESHOLDS,
): ThresholdPoint[] => thresholds.map((threshold) => pointAt(pairs, threshold));

// Highest F1; a tie goes to higher precision (fewer wrongly dropped topics), then to the higher
// threshold (the more conservative setting). Null for an empty sweep.
export const bestThreshold = (points: readonly ThresholdPoint[]): ThresholdPoint | null => {
  let best: ThresholdPoint | null = null;
  for (const point of points) {
    if (!best) {
      best = point;
      continue;
    }
    const f1 = point.metrics.f1 - best.metrics.f1;
    const precision = point.metrics.precision - best.metrics.precision;
    if (f1 > EPSILON) best = point;
    else if (Math.abs(f1) <= EPSILON) {
      if (precision > EPSILON) best = point;
      else if (Math.abs(precision) <= EPSILON && point.threshold > best.threshold) best = point;
    }
  }
  return best;
};
