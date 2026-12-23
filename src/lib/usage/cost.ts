import type { EmbeddingModelId } from "@/lib/embeddings/providers";
import type { ModelId } from "@/lib/llm/models";
import { EMBEDDING_PRICES, LLM_PRICES, WEB_SEARCH_USD_PER_1K } from "@/lib/usage/prices";

export type LlmCostInput = {
  model: ModelId;
  inputTokens: number;
  outputTokens: number;
  webSearches?: number;
};

const MTOK = 1_000_000;

// Rounded to 5 decimals to match `usage_events.cost_usd numeric(10,5)`.
export const roundUsd = (usd: number): number => Math.round(usd * 1e5) / 1e5;

export const llmCostUsd = ({ model, inputTokens, outputTokens, webSearches = 0 }: LlmCostInput): number => {
  const price = LLM_PRICES[model];
  const tokens = (inputTokens * price.inputPerMTok + outputTokens * price.outputPerMTok) / MTOK;
  const searches = (webSearches * WEB_SEARCH_USD_PER_1K) / 1_000;
  return roundUsd(tokens + searches);
};

export const embeddingCostUsd = ({ model, tokens }: { model: EmbeddingModelId; tokens: number }): number =>
  roundUsd((tokens * EMBEDDING_PRICES[model].perMTok) / MTOK);

// docs/coins-and-costs.md: 1 coin = $0.01 retail, retail ≈ 3× provider cost.
export const RETAIL_MARKUP = 3;
export const USD_PER_COIN = 0.01;
// $0.01 per coin in 1e-5 USD steps; an integer so the division stays exact.
const STEPS_PER_COIN = 1_000;

// Coins for a provider cost: ceil(costUsd × 3 / $0.01), at least 1 for any non-zero cost, 0 for free.
// Works on whole 1e-5 USD steps (the numeric(10,5) precision) so float noise can't add a coin
// (0.07 × 300 = 21.000000000000004 in floats).
export const usdToCoins = (costUsd: number): number => {
  if (!Number.isFinite(costUsd) || costUsd < 0) {
    throw new RangeError(`usdToCoins: cost must be a finite number >= 0, got ${costUsd}`);
  }
  const steps = Math.round(costUsd * 1e5);
  if (steps === 0) return costUsd > 0 ? 1 : 0;
  return Math.ceil((steps * RETAIL_MARKUP) / STEPS_PER_COIN);
};
