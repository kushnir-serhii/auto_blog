import type { EmbedResult } from "@/lib/embeddings/embedding-provider";
import { estimateTokens } from "@/lib/embeddings/embedding-input";
import { fixtureVector } from "@/lib/embeddings/fixture-vectors";

// Fixture-mode result shared by every client: hashed vectors, estimated tokens, no network.
export const fixtureEmbed = (texts: readonly string[], dimensions: number): EmbedResult => ({
  vectors: texts.map((text) => fixtureVector(text, dimensions)),
  usage: { tokens: estimateTokens(texts), estimated: true },
  mode: "fixture",
});
