import { basicDedupe } from "@/features/scout/dedupe/basic-dedupe";
import { cosineSimilarity } from "@/features/scout/dedupe/cosine-similarity";
import { DEDUPE_THRESHOLDS } from "@/features/scout/dedupe/dedupe-thresholds";
import type { DedupePair, DedupePairItem } from "@/features/scout/dedupe/eval/dedupe-dataset";
import { evalMetrics, kindRates } from "@/features/scout/dedupe/eval/eval-metrics";
import type { EvalMetrics, KindRates } from "@/features/scout/dedupe/eval/eval-metrics";
import { bestThreshold, pointAt, sweepThresholds } from "@/features/scout/dedupe/eval/threshold-sweep";
import type { ScoredPair, ThresholdPoint } from "@/features/scout/dedupe/eval/threshold-sweep";
import { itemEmbeddingText } from "@/features/scout/dedupe/item-embedding-text";
import type { DedupeStrategyId } from "@/features/scout/strategies";
import type { EmbeddingFetch, EmbeddingMode } from "@/lib/embeddings/embedding-provider";
import { getEmbeddingProvider } from "@/lib/embeddings/get-embedding-provider";
import type { SourceItem } from "@/lib/sources/source-item";
import { embeddingCostUsd } from "@/lib/usage/cost";

// Runs one duplicate-check strategy over the labeled pairs (spec 004 slice 8). `basic` = the
// production basic check (normalized link or title equal); embedding strategies = basic OR
// cosine(a, b) ≥ threshold, swept over SWEEP_THRESHOLDS. All texts of a strategy go to the provider
// in one `embed` call (the client splits it into its batch size). Without `live` every provider
// is forced into fixture mode, so there is no network even when keys are set.

export type EvalPointRole = "current" | "best" | "requested";
// threshold null = the basic check (no threshold).
export type EvalPoint = { role: EvalPointRole; threshold: number | null; metrics: EvalMetrics; perKind: KindRates };

export type StrategyEvalResult = {
  strategy: DedupeStrategyId;
  // null for `basic` (no embedding call).
  mode: EmbeddingMode | null;
  model: string | null;
  pairs: number;
  // Basic: one `current` point with threshold null. Embedding strategies: `current` (DEDUPE_THRESHOLDS)
  // and `best` (by F1), or `requested` instead of `best` when a threshold was given.
  points: EvalPoint[];
  bestThreshold: number | null;
  sweep: ThresholdPoint[];
  // Wall time of the embedding call; 0 for basic.
  latencyMs: number;
  texts: number;
  tokens: number;
  tokensEstimated: boolean;
  costUsd: number;
};

export type RunStrategyEvalInput = {
  strategy: DedupeStrategyId;
  pairs: readonly DedupePair[];
  live: boolean;
  // Report at this threshold instead of the best one (embedding strategies only).
  threshold?: number;
  fetch?: EmbeddingFetch;
  now?: () => number;
};

// A pair item as the source item the basic check expects; only title and url are compared.
const asSourceItem = (item: DedupePairItem): SourceItem => ({
  title: item.title,
  url: item.url ?? "",
  summary: item.summary ?? "",
  publishedAt: null,
  publisher: null,
  source: { kind: "rss", ref: "eval" },
});

// b is a basic duplicate of a when the production check drops it with a as the only recent topic.
export const isBasicDuplicate = (pair: Pick<DedupePair, "a" | "b">): boolean =>
  basicDedupe([asSourceItem(pair.b)], [{ title: pair.a.title, sourceUrls: pair.a.url ? [pair.a.url] : [] }]).dropped
    .length > 0;

export const pairItemText = (item: DedupePairItem): string =>
  itemEmbeddingText({ title: item.title, summary: item.summary ?? "" });

const runBasic = (pairs: readonly DedupePair[]): StrategyEvalResult => {
  const predictions = pairs.map((pair) => ({ label: pair.label, kind: pair.kind, predictedDuplicate: isBasicDuplicate(pair) }));
  return {
    strategy: "basic",
    mode: null,
    model: null,
    pairs: pairs.length,
    points: [{ role: "current", threshold: null, metrics: evalMetrics(predictions), perKind: kindRates(predictions) }],
    bestThreshold: null,
    sweep: [],
    latencyMs: 0,
    texts: 0,
    tokens: 0,
    tokensEstimated: false,
    costUsd: 0,
  };
};

export const runStrategyEval = async ({
  strategy,
  pairs,
  live,
  threshold,
  fetch,
  now = () => performance.now(),
}: RunStrategyEvalInput): Promise<StrategyEvalResult> => {
  if (strategy === "basic") return runBasic(pairs);

  const provider = getEmbeddingProvider(strategy);
  const texts = [...new Set(pairs.flatMap((pair) => [pairItemText(pair.a), pairItemText(pair.b)]))];
  const started = now();
  const result = await provider.embed(texts, { fetch, ...(live ? {} : { mode: "fixture" }) });
  const latencyMs = Math.round(now() - started);

  const vectorOf = new Map(texts.map((text, index) => [text, result.vectors[index]]));
  const scored: ScoredPair[] = pairs.map((pair) => {
    const a = vectorOf.get(pairItemText(pair.a));
    const b = vectorOf.get(pairItemText(pair.b));
    if (!a || !b) throw new Error(`no embedding for pair ${pair.id}`);
    return { label: pair.label, kind: pair.kind, basicDuplicate: isBasicDuplicate(pair), similarity: cosineSimilarity(a, b) };
  });

  const sweep = sweepThresholds(scored);
  const best = bestThreshold(sweep);
  const current: EvalPoint = { role: "current", ...pointAt(scored, DEDUPE_THRESHOLDS[strategy]) };
  const second: EvalPoint | null =
    threshold !== undefined ? { role: "requested", ...pointAt(scored, threshold) } : best ? { role: "best", ...best } : null;

  return {
    strategy,
    mode: result.mode,
    model: provider.model,
    pairs: pairs.length,
    points: second ? [current, second] : [current],
    bestThreshold: best?.threshold ?? null,
    sweep,
    latencyMs,
    texts: texts.length,
    tokens: result.usage.tokens,
    tokensEstimated: result.usage.estimated,
    costUsd: embeddingCostUsd({ model: provider.model, tokens: result.usage.tokens }),
  };
};

export type LiveEnvStatus = { voyageKey: boolean; supabase: boolean };

// Why a strategy can't run with --live, or null when it can. Without its env a provider would fall
// back to fixture vectors silently, which would make a "live" report meaningless.
export const liveRunBlocker = (strategy: DedupeStrategyId, env: LiveEnvStatus): string | null => {
  switch (strategy) {
    case "basic":
      return null;
    case "voyage":
      return env.voyageKey ? null : "--live with voyage needs VOYAGE_API_KEY (in .env.local or the shell).";
    case "supabase_gte":
      return env.supabase
        ? null
        : "--live with supabase_gte needs NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, and the `embed` Edge Function deployed (or `pnpm exec supabase functions serve embed` locally).";
    default: {
      const unknown: never = strategy;
      throw new Error(`unknown strategy ${String(unknown)}`);
    }
  }
};
