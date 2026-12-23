import type { DedupeProvider } from "@/lib/embeddings/providers";

export type EmbeddingErrorKind = "invalid_input" | "timeout" | "network" | "http" | "invalid_response";

// Typed failure of an embedding call. The message never carries keys or the request body.
export class EmbeddingError extends Error {
  readonly kind: EmbeddingErrorKind;
  readonly provider: DedupeProvider;
  readonly status: number | null;

  constructor(provider: DedupeProvider, kind: EmbeddingErrorKind, message: string, status: number | null = null) {
    super(`${provider} embeddings ${kind}: ${message}`);
    this.name = "EmbeddingError";
    this.provider = provider;
    this.kind = kind;
    this.status = status;
  }
}
