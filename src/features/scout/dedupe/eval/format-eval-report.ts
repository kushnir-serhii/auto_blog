import { DEDUPE_PAIR_KINDS, DEDUPE_PAIR_LANGS } from "@/features/scout/dedupe/eval/dedupe-dataset";
import type { DedupePair, DedupePairKind } from "@/features/scout/dedupe/eval/dedupe-dataset";
import type { KindRates } from "@/features/scout/dedupe/eval/eval-metrics";
import type { EvalPoint, StrategyEvalResult } from "@/features/scout/dedupe/eval/run-dedupe-eval";

// Console table and Markdown report of a dedupe eval run. Pure (no clock, no fs).

export type DedupeEvalReport = {
  createdAt: string;
  live: boolean;
  dataset: { pairs: number; byKind: Record<DedupePairKind, number>; byLang: Record<string, number> };
  results: StrategyEvalResult[];
};

export const datasetSummary = (pairs: readonly DedupePair[]): DedupeEvalReport["dataset"] => {
  const count = (match: (pair: DedupePair) => boolean): number => pairs.filter(match).length;
  return {
    pairs: pairs.length,
    byKind: {
      same_story_reworded: count((pair) => pair.kind === "same_story_reworded"),
      same_url_variant: count((pair) => pair.kind === "same_url_variant"),
      same_topic_different_story: count((pair) => pair.kind === "same_topic_different_story"),
      unrelated: count((pair) => pair.kind === "unrelated"),
    },
    byLang: Object.fromEntries(DEDUPE_PAIR_LANGS.map((lang) => [lang, count((pair) => pair.lang === lang)])),
  };
};

const KIND_SHORT: Readonly<Record<DedupePairKind, string>> = {
  same_story_reworded: "reworded",
  same_url_variant: "url variant",
  same_topic_different_story: "same topic",
  unrelated: "unrelated",
};

const fixed = (value: number, digits = 3): string => value.toFixed(digits);
const thresholdText = (point: EvalPoint): string => (point.threshold === null ? "-" : `${fixed(point.threshold, 2)} ${point.role}`);
const usd = (value: number): string => `$${value.toFixed(5)}`;

const kindLine = (perKind: KindRates): string =>
  DEDUPE_PAIR_KINDS.map((kind) => {
    const rate = perKind[kind];
    const measure = rate.measure === "recall" ? "recall" : "FP rate";
    return `${KIND_SHORT[kind]} ${measure} ${fixed(rate.rate, 2)} (${rate.predictedDuplicate}/${rate.total})`;
  }).join(" · ");

type Row = string[];

const HEADER: Row = ["strategy", "mode", "threshold", "prec", "recall", "F1", "acc", "TP/FP/FN/TN", "ms", "tokens", "cost"];

const rowsOf = (result: StrategyEvalResult): Row[] =>
  result.points.map((point, index) => {
    const { precision, recall, f1, accuracy, confusion } = point.metrics;
    const first = index === 0;
    return [
      first ? result.strategy : "",
      first ? (result.mode ?? "-") : "",
      thresholdText(point),
      fixed(precision),
      fixed(recall),
      fixed(f1),
      fixed(accuracy),
      `${confusion.tp}/${confusion.fp}/${confusion.fn}/${confusion.tn}`,
      first ? String(result.latencyMs) : "",
      first ? `${result.tokens}${result.tokensEstimated ? "~" : ""}` : "",
      first ? usd(result.costUsd) : "",
    ];
  });

const padTable = (rows: readonly Row[]): string => {
  const widths = HEADER.map((_, column) => Math.max(...rows.map((row) => (row[column] ?? "").length)));
  return rows.map((row) => row.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join("  ").trimEnd()).join("\n");
};

// Compact fixed-width table for the terminal, one block per strategy plus its per-kind rates.
export const formatEvalTable = (report: DedupeEvalReport): string => {
  const table = padTable([HEADER, ...report.results.flatMap(rowsOf)]);
  const kinds = report.results.flatMap((result) =>
    result.points.map((point) => `  ${result.strategy} @ ${point.threshold === null ? "basic" : fixed(point.threshold, 2)}: ${kindLine(point.perKind)}`),
  );
  const { pairs, byKind } = report.dataset;
  const lines = [
    `Dedupe eval · ${report.live ? "LIVE" : "fixture (no network; checks the harness, not real thresholds)"} · ${pairs} pairs`,
    `  ${DEDUPE_PAIR_KINDS.map((kind) => `${KIND_SHORT[kind]} ${byKind[kind]}`).join(" · ")}`,
    "",
    table,
    "",
    "Per kind (recall for duplicate kinds, false-positive rate for distinct kinds):",
    ...kinds,
    "",
    "tokens~ = estimated (chars / 4). Cost is printed only; it is not written to usage_events.",
  ];
  return lines.join("\n");
};

const markdownRow = (cells: readonly string[]): string => `| ${cells.join(" | ")} |`;

export const formatEvalMarkdown = (report: DedupeEvalReport): string => {
  const { pairs, byKind, byLang } = report.dataset;
  const summary = [markdownRow(HEADER), markdownRow(HEADER.map(() => "---")), ...report.results.flatMap(rowsOf).map(markdownRow)];
  const perKindHeader = ["strategy", "threshold", ...DEDUPE_PAIR_KINDS.map((kind) => `${KIND_SHORT[kind]} (${byKind[kind]})`)];
  const perKind = [
    markdownRow(perKindHeader),
    markdownRow(perKindHeader.map(() => "---")),
    ...report.results.flatMap((result) =>
      result.points.map((point) =>
        markdownRow([
          result.strategy,
          thresholdText(point),
          ...DEDUPE_PAIR_KINDS.map((kind) => {
            const rate = point.perKind[kind];
            return `${fixed(rate.rate, 2)} (${rate.predictedDuplicate}/${rate.total})`;
          }),
        ]),
      ),
    ),
  ];
  const sweeps = report.results
    .filter((result) => result.sweep.length > 0)
    .flatMap((result) => [
      "",
      `### Sweep: ${result.strategy}${result.model ? ` (${result.model})` : ""}`,
      "",
      markdownRow(["threshold", "prec", "recall", "F1", "acc", "TP/FP/FN/TN"]),
      markdownRow(["---", "---", "---", "---", "---", "---"]),
      ...result.sweep.map(({ threshold, metrics }) =>
        markdownRow([
          `${fixed(threshold, 2)}${threshold === result.bestThreshold ? " (best)" : ""}`,
          fixed(metrics.precision),
          fixed(metrics.recall),
          fixed(metrics.f1),
          fixed(metrics.accuracy),
          `${metrics.confusion.tp}/${metrics.confusion.fp}/${metrics.confusion.fn}/${metrics.confusion.tn}`,
        ]),
      ),
    ]);

  return [
    `# Dedupe eval — ${report.createdAt}`,
    "",
    `- Mode: ${report.live ? "live (real embeddings)" : "fixture (hashed vectors, no network: checks the harness, not real thresholds)"}`,
    `- Pairs: ${pairs} (${DEDUPE_PAIR_KINDS.map((kind) => `${kind} ${byKind[kind]}`).join(", ")}; ${Object.entries(byLang)
      .map(([lang, count]) => `${lang} ${count}`)
      .join(", ")})`,
    "- Duplicate = basic match (normalized link or title) or cosine ≥ threshold. `current` = DEDUPE_THRESHOLDS; `best` = highest F1 (tie → higher precision).",
    "- Cost is printed only (not written to `usage_events`); `~` = estimated tokens.",
    "",
    "## Summary",
    "",
    ...summary,
    "",
    "## Per kind",
    "",
    "Recall for duplicate kinds (reworded, url variant), false-positive rate for distinct kinds (same topic, unrelated).",
    "",
    ...perKind,
    ...sweeps,
    "",
  ].join("\n");
};
