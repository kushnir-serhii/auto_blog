import type { ModelId } from "@/lib/llm/models";
import { LLM_PRICES, WEB_SEARCH_USD_PER_1K } from "@/lib/usage/prices";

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
