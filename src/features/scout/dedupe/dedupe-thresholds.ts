import type { DedupeProvider } from "@/lib/embeddings/providers";

// Cosine similarity at or above which an item counts as a repeat, per embedding provider. Starting
// values; `pnpm eval:dedupe` (spec 004 slice 8) tunes them on live vectors.
export const DEDUPE_THRESHOLDS: Readonly<Record<DedupeProvider, number>> = {
  voyage: 0.88,
  supabase_gte: 0.9,
};
