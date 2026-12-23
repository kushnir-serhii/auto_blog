import type { EmbeddingModelId } from "@/lib/embeddings/providers";
import type { ModelId } from "@/lib/llm/models";

// Provider prices in USD. MUST stay in step with docs/coins-and-costs.md → "Unit prices";
// change both together.

export type TokenPrice = {
  inputPerMTok: number;
  outputPerMTok: number;
};

export const LLM_PRICES = {
  "claude-sonnet-5-5": { inputPerMTok: 2, outputPerMTok: 10 },
  "claude-haiku-5-5": { inputPerMTok: 0.1, outputPerMTok: 0.5 },
} as const satisfies Record<ModelId, TokenPrice>;

// Claude web search tool: $10 per 1,000 searches (tokens billed separately).
export const WEB_SEARCH_USD_PER_1K = 10;

// Embeddings (004 dedupe), USD per 1M input tokens. Voyage list price (the free tier's first 200M
// tokens are logged at list price too, so runs stay comparable); gte-small runs in a Supabase Edge
// Function on the free tier: $0.
export const EMBEDDING_PRICES = {
  "voyage-3.5-lite": { perMTok: 0.02 },
  "gte-small": { perMTok: 0 },
} as const satisfies Record<EmbeddingModelId, { perMTok: number }>;
