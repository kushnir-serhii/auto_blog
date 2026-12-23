import type { EmbeddingProvider } from "@/lib/embeddings/embedding-provider";
import type { DedupeProvider } from "@/lib/embeddings/providers";
import { supabaseGteProvider } from "@/lib/embeddings/supabase-gte";
import { voyageProvider } from "@/lib/embeddings/voyage";

export const EMBEDDING_PROVIDERS: Readonly<Record<DedupeProvider, EmbeddingProvider>> = {
  voyage: voyageProvider,
  supabase_gte: supabaseGteProvider,
};

export const getEmbeddingProvider = (id: DedupeProvider): EmbeddingProvider => EMBEDDING_PROVIDERS[id];
