import { basicDedupe } from "@/features/scout/dedupe/basic-dedupe";
import type { BasicDropReason, RecentTopicKeys } from "@/features/scout/dedupe/basic-dedupe";
import { cosineSimilarity } from "@/features/scout/dedupe/cosine-similarity";
import { DEDUPE_THRESHOLDS } from "@/features/scout/dedupe/dedupe-thresholds";
import { itemEmbeddingText } from "@/features/scout/dedupe/item-embedding-text";
import { mapWithConcurrency } from "@/features/scout/dedupe/map-with-concurrency";
import type { DedupeStrategyId } from "@/features/scout/strategies";
import type { FindSimilarTopicsInput, SimilarTopic } from "@/lib/db/topics";
import type { EmbeddingFetch, EmbeddingMode } from "@/lib/embeddings/embedding-provider";
import { embedWithUsage } from "@/lib/embeddings/embed-with-usage";
import type { DedupeProvider, EmbeddingModelId } from "@/lib/embeddings/providers";
import type { SourceItem } from "@/lib/sources/source-item";

// Step 2 of a scout run: drop what the brand has already seen, with the brand's strategy.
// - `basic`: links and titles against recent topics and within the batch (free).
// - `voyage` / `supabase_gte`: basic first, then one embedding call for the rest; an item is dropped
//   when a past topic of the brand (same provider) or an earlier kept item of this batch is at least
//   the provider's threshold similar. Embeddings are returned with the kept items.

export const SIMILAR_LOOKUP_CONCURRENCY = 5;

export type DedupeDropReason = BasicDropReason | "similar_topic" | "similar_item";

export type DedupeDeps = {
  // `(input) => findSimilarTopics(serviceClient, input)` in the task; a fake in tests.
  findSimilarTopics: (input: FindSimilarTopicsInput) => Promise<SimilarTopic[]>;
  // Passed to the embedding client (live mode only).
  fetch?: EmbeddingFetch;
  concurrency?: number;
};

export type DedupeItemsInput = {
  strategy: DedupeStrategyId;
  items: readonly SourceItem[];
  recent: readonly RecentTopicKeys[];
  brandId: string;
  jobId: string;
  ownerId: string;
  // Overrides the provider's DEDUPE_THRESHOLDS value (eval sweeps).
  threshold?: number;
  deps: DedupeDeps;
};

export type DedupeKept = { item: SourceItem; embedding: number[] | null };
export type DedupeDropped = { item: SourceItem; reason: DedupeDropReason; similarity?: number };

export type DedupeEmbeddingInfo = {
  provider: DedupeProvider;
  model: EmbeddingModelId;
  mode: EmbeddingMode | null;
  threshold: number;
  tokens: number;
  costUsd: number;
};

export type DedupeItemsResult = {
  kept: DedupeKept[];
  dropped: DedupeDropped[];
  stats: { afterBasic: number; afterEmbedding: number | null };
  // null for `basic`.
  embedding: DedupeEmbeddingInfo | null;
  ms: number;
};

const elapsed = (start: number): number => Math.round(performance.now() - start);

const embeddingDedupe = async (
  provider: DedupeProvider,
  items: readonly SourceItem[],
  input: DedupeItemsInput,
): Promise<{ kept: DedupeKept[]; dropped: DedupeDropped[]; embedding: DedupeEmbeddingInfo }> => {
  const threshold = input.threshold ?? DEDUPE_THRESHOLDS[provider];
  const embedded = await embedWithUsage({
    jobId: input.jobId,
    ownerId: input.ownerId,
    provider,
    texts: items.map(itemEmbeddingText),
    fetch: input.deps.fetch,
  });
  const embedding: DedupeEmbeddingInfo = {
    provider,
    model: embedded.model,
    mode: embedded.mode,
    threshold,
    tokens: embedded.tokens,
    costUsd: embedded.costUsd,
  };
  const candidates = items.flatMap((item, index) => {
    const vector = embedded.vectors[index];
    return vector ? [{ item, vector }] : [];
  });

  const matches = await mapWithConcurrency(candidates, input.deps.concurrency ?? SIMILAR_LOOKUP_CONCURRENCY, (candidate) =>
    input.deps.findSimilarTopics({ brandId: input.brandId, provider, embedding: candidate.vector, threshold, limit: 1 }),
  );

  const kept: DedupeKept[] = [];
  const dropped: DedupeDropped[] = [];
  candidates.forEach((candidate, index) => {
    const pastMatch = matches[index]?.[0];
    if (pastMatch) {
      dropped.push({ item: candidate.item, reason: "similar_topic", similarity: pastMatch.similarity });
      return;
    }
    let closest = -1;
    for (const earlier of kept) {
      if (earlier.embedding) closest = Math.max(closest, cosineSimilarity(candidate.vector, earlier.embedding));
    }
    if (closest >= threshold) {
      dropped.push({ item: candidate.item, reason: "similar_item", similarity: closest });
      return;
    }
    kept.push({ item: candidate.item, embedding: candidate.vector });
  });
  return { kept, dropped, embedding };
};

export const dedupeItems = async (input: DedupeItemsInput): Promise<DedupeItemsResult> => {
  const started = performance.now();
  const basic = basicDedupe(input.items, input.recent);
  const basicDropped: DedupeDropped[] = basic.dropped.map(({ item, reason }) => ({ item, reason }));
  const afterBasic = basic.kept.length;

  if (input.strategy === "basic") {
    return {
      kept: basic.kept.map((item) => ({ item, embedding: null })),
      dropped: basicDropped,
      stats: { afterBasic, afterEmbedding: null },
      embedding: null,
      ms: elapsed(started),
    };
  }

  const result = await embeddingDedupe(input.strategy, basic.kept, input);
  return {
    kept: result.kept,
    dropped: [...basicDropped, ...result.dropped],
    stats: { afterBasic, afterEmbedding: result.kept.length },
    embedding: result.embedding,
    ms: elapsed(started),
  };
};
