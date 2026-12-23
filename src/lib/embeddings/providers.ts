// Embedding providers used for topic dedupe (004). Pure: no env, no network; the clients that call
// them are built on these ids in slice 3. Mirrors the `topic_embeddings.provider` check and the
// per-provider dimension check in supabase/migrations/*_topic_scout.sql.

export const DEDUPE_PROVIDERS = ["voyage", "supabase_gte"] as const;
export type DedupeProvider = (typeof DEDUPE_PROVIDERS)[number];

export const EMBEDDING_DIMENSIONS: Readonly<Record<DedupeProvider, number>> = {
  voyage: 512,
  supabase_gte: 384,
};

export const isDedupeProvider = (value: string): value is DedupeProvider =>
  DEDUPE_PROVIDERS.some((provider) => provider === value);
