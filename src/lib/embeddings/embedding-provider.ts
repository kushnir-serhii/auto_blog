import type { DedupeProvider, EmbeddingModelId } from "@/lib/embeddings/providers";

// The interface every embedding client implements (004 dedupe). Without its env a client runs in
// fixture mode: deterministic vectors from the text (fixture-vectors.ts), no network.

export type EmbeddingFetch = (url: string, init: RequestInit) => Promise<Response>;

export type EmbedOptions = {
  // Injectable for tests; defaults to the global fetch (live mode only).
  fetch?: EmbeddingFetch;
  timeoutMs?: number;
  // "fixture" forces fixture vectors even when the provider's env is set (the dedupe eval without
  // `--live`); unset = live when the env is set, fixture otherwise.
  mode?: "fixture";
};

export type EmbeddingMode = "live" | "fixture";

export type EmbedResult = {
  // One unit-length vector per input text, in input order, `dimensions` long.
  vectors: number[][];
  // Voyage live: the API's `total_tokens`; otherwise estimated (chars / 4).
  usage: { tokens: number; estimated: boolean };
  mode: EmbeddingMode;
};

export type EmbeddingProvider = {
  id: DedupeProvider;
  model: EmbeddingModelId;
  dimensions: number;
  embed: (texts: readonly string[], options?: EmbedOptions) => Promise<EmbedResult>;
};

// Longest text sent to a provider; longer texts are cut (the `embed` Edge Function rejects more).
// Dedupe texts are a title plus a short snippet, far below this.
export const EMBEDDING_TEXT_MAX = 2_000;
