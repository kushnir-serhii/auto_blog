import { LABEL_OF_KIND } from "@/features/scout/dedupe/eval/dedupe-dataset";
import type { DedupePairKind, DedupePairLabel } from "@/features/scout/dedupe/eval/dedupe-dataset";

// Classification metrics of the dedupe eval. "Positive" = duplicate. Pure.

export type EvalPrediction = { label: DedupePairLabel; kind: DedupePairKind; predictedDuplicate: boolean };

export type Confusion = { tp: number; fp: number; fn: number; tn: number };

export type EvalMetrics = {
  // 0 when nothing was predicted duplicate (no positives to be precise about).
  precision: number;
  // 0 when the set has no duplicates.
  recall: number;
  f1: number;
  accuracy: number;
  confusion: Confusion;
};

// Per kind: share of its pairs predicted duplicate. For duplicate kinds that is their recall, for
// distinct kinds their false-positive rate.
export type KindRate = {
  measure: "recall" | "false_positive_rate";
  total: number;
  predictedDuplicate: number;
  rate: number;
};
export type KindRates = Record<DedupePairKind, KindRate>;

const ratio = (part: number, whole: number): number => (whole === 0 ? 0 : part / whole);

export const confusionOf = (predictions: readonly EvalPrediction[]): Confusion => {
  const confusion: Confusion = { tp: 0, fp: 0, fn: 0, tn: 0 };
  for (const { label, predictedDuplicate } of predictions) {
    if (label === "duplicate") {
      if (predictedDuplicate) confusion.tp += 1;
      else confusion.fn += 1;
    } else if (predictedDuplicate) confusion.fp += 1;
    else confusion.tn += 1;
  }
  return confusion;
};

export const metricsOf = (confusion: Confusion): EvalMetrics => {
  const { tp, fp, fn, tn } = confusion;
  const precision = ratio(tp, tp + fp);
  const recall = ratio(tp, tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1, accuracy: ratio(tp + tn, tp + fp + fn + tn), confusion };
};

export const evalMetrics = (predictions: readonly EvalPrediction[]): EvalMetrics => metricsOf(confusionOf(predictions));

const kindRate = (predictions: readonly EvalPrediction[], kind: DedupePairKind): KindRate => {
  const ofKind = predictions.filter((prediction) => prediction.kind === kind);
  const predictedDuplicate = ofKind.filter((prediction) => prediction.predictedDuplicate).length;
  return {
    measure: LABEL_OF_KIND[kind] === "duplicate" ? "recall" : "false_positive_rate",
    total: ofKind.length,
    predictedDuplicate,
    rate: ratio(predictedDuplicate, ofKind.length),
  };
};

export const kindRates = (predictions: readonly EvalPrediction[]): KindRates => ({
  same_story_reworded: kindRate(predictions, "same_story_reworded"),
  same_url_variant: kindRate(predictions, "same_url_variant"),
  same_topic_different_story: kindRate(predictions, "same_topic_different_story"),
  unrelated: kindRate(predictions, "unrelated"),
});
