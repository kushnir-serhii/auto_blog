// Embedding providers used for topic dedupe (004). Pure: no env, no network; the clients that call
// them live next to this file. Mirrors the `topic_embeddings.provider` check and the per-provider
// dimension check in supabase/migrations/*_topic_scout.sql.

export const DEDUPE_PROVIDERS = ["voyage", "supabase_gte"] as const;
export type DedupeProvider = (typeof DEDUPE_PROVIDERS)[number];

export const EMBEDDING_DIMENSIONS: Readonly<Record<DedupeProvider, number>> = {
  voyage: 512,
  supabase_gte: 384,
};

// The one place embedding model ids live (stored in `topic_embeddings.model` and `usage_events.model`).
export const EMBEDDING_MODELS = {
  voyage: "voyage-3.5-lite",
  supabase_gte: "gte-small",
} as const satisfies Record<DedupeProvider, string>;
export type EmbeddingModelId = (typeof EMBEDDING_MODELS)[DedupeProvider];

export const isDedupeProvider = (value: string): value is DedupeProvider =>
  DEDUPE_PROVIDERS.some((provider) => provider === value);
