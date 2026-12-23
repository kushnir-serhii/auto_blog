import { z } from "zod";
import { EMBEDDING_TEXT_MAX } from "@/lib/embeddings/embedding-provider";
import { EmbeddingError } from "@/lib/embeddings/embedding-error";
import type { DedupeProvider } from "@/lib/embeddings/providers";

const textsSchema = z.array(z.string().trim().min(1, "empty text"));

// Validates the texts of one embed call (non-empty after trimming) and cuts each to EMBEDDING_TEXT_MAX.
export const prepareTexts = (provider: DedupeProvider, texts: readonly string[]): string[] => {
  const parsed = textsSchema.safeParse(texts);
  if (!parsed.success) {
    throw new EmbeddingError(provider, "invalid_input", parsed.error.issues[0]?.message ?? "invalid texts");
  }
  return parsed.data.map((text) => text.slice(0, EMBEDDING_TEXT_MAX));
};

// Rough chars/4 token estimate (same rule as the LLM fixtures), at least 1 per text.
export const estimateTokens = (texts: readonly string[]): number =>
  texts.reduce((sum, text) => sum + Math.max(1, Math.ceil(text.length / 4)), 0);

export const chunk = <T>(items: readonly T[], size: number): T[][] => {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) chunks.push(items.slice(start, start + size));
  return chunks;
};
