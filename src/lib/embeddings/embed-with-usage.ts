import type { EmbedOptions, EmbeddingMode } from "@/lib/embeddings/embedding-provider";
import { getEmbeddingProvider } from "@/lib/embeddings/get-embedding-provider";
import type { DedupeProvider, EmbeddingModelId } from "@/lib/embeddings/providers";
import { embeddingCostUsd, usdToCoins } from "@/lib/usage/cost";
import { recordUsage } from "@/lib/usage/record-usage";
import type { UsageProvider } from "@/lib/usage/record-usage";

// The only embedding entry point for features and tasks: one call → one usage event (fixture calls
// too, units.mode = "fixture"). Voyage is billed per token; gte-small runs on Supabase for free and
// is logged with cost 0 and its units, so strategies stay comparable on the Usage page.
// An empty `texts` makes no call and records nothing.

const USAGE_PROVIDER: Readonly<Record<DedupeProvider, UsageProvider>> = {
  voyage: "voyage",
  supabase_gte: "supabase",
};

export type EmbedWithUsageInput = {
  jobId: string;
  ownerId: string;
  provider: DedupeProvider;
  texts: readonly string[];
} & EmbedOptions;

export type EmbedWithUsageResult = {
  vectors: number[][];
  model: EmbeddingModelId;
  // null when `texts` was empty and nothing was called.
  mode: EmbeddingMode | null;
  tokens: number;
  costUsd: number;
  coins: number;
};

export const embedWithUsage = async ({
  jobId,
  ownerId,
  provider,
  texts,
  ...options
}: EmbedWithUsageInput): Promise<EmbedWithUsageResult> => {
  const client = getEmbeddingProvider(provider);
  if (texts.length === 0) {
    return { vectors: [], model: client.model, mode: null, tokens: 0, costUsd: 0, coins: 0 };
  }
  const result = await client.embed(texts, options);
  const costUsd = embeddingCostUsd({ model: client.model, tokens: result.usage.tokens });
  await recordUsage({
    jobId,
    ownerId,
    provider: USAGE_PROVIDER[provider],
    model: client.model,
    units: {
      inputTokens: result.usage.tokens,
      tokensEstimated: result.usage.estimated,
      texts: texts.length,
      dimensions: client.dimensions,
      task: "dedupe",
      mode: result.mode,
    },
    costUsd,
  });
  return { vectors: result.vectors, model: client.model, mode: result.mode, tokens: result.usage.tokens, costUsd, coins: usdToCoins(costUsd) };
};
