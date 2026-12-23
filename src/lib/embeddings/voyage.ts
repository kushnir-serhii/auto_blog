import { z } from "zod";
import { getVoyageEnv } from "@/lib/env";
import type { EmbedOptions, EmbeddingProvider, EmbedResult } from "@/lib/embeddings/embedding-provider";
import { EmbeddingError } from "@/lib/embeddings/embedding-error";
import { chunk, prepareTexts } from "@/lib/embeddings/embedding-input";
import { fixtureEmbed } from "@/lib/embeddings/fixture-embed";
import { postJson } from "@/lib/embeddings/post-json";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODELS } from "@/lib/embeddings/providers";

// Voyage AI embeddings (https://docs.voyageai.com/reference/embeddings-api): plain fetch, no SDK.
// No VOYAGE_API_KEY → fixture vectors. `input_type: "document"` for stored topics and new
// candidates alike: dedupe compares documents with documents, so both sides get the same prompt
// and the similarity stays symmetric.

export const VOYAGE_URL = "https://api.voyageai.com/v1/embeddings";
export const VOYAGE_TIMEOUT_MS = 15_000;
// Voyage accepts up to 1,000 inputs per request; smaller batches keep each request well inside the
// timeout and the per-request token cap.
export const VOYAGE_BATCH_MAX = 128;

const ID = "voyage";
const MODEL = EMBEDDING_MODELS.voyage;
const DIMENSIONS = EMBEDDING_DIMENSIONS.voyage;

const responseSchema = z.object({
  data: z.array(z.object({ embedding: z.array(z.number()).length(DIMENSIONS), index: z.number().int().min(0) })),
  usage: z.object({ total_tokens: z.number().int().min(0) }),
});

const embedBatch = async (
  texts: string[],
  apiKey: string,
  options: EmbedOptions,
): Promise<{ vectors: number[][]; tokens: number }> => {
  const json = await postJson({
    provider: ID,
    url: VOYAGE_URL,
    headers: { authorization: `Bearer ${apiKey}` },
    body: { input: texts, model: MODEL, output_dimension: DIMENSIONS, input_type: "document" },
    timeoutMs: options.timeoutMs ?? VOYAGE_TIMEOUT_MS,
    fetch: options.fetch,
  });
  const parsed = responseSchema.safeParse(json);
  if (!parsed.success) {
    throw new EmbeddingError(ID, "invalid_response", parsed.error.issues[0]?.message ?? "unexpected shape");
  }
  const byIndex = [...parsed.data.data].sort((a, b) => a.index - b.index);
  const indexesMatch = byIndex.length === texts.length && byIndex.every((row, position) => row.index === position);
  if (!indexesMatch) {
    throw new EmbeddingError(ID, "invalid_response", `expected ${texts.length} embeddings, got ${byIndex.length}`);
  }
  return { vectors: byIndex.map((row) => row.embedding), tokens: parsed.data.usage.total_tokens };
};

const embed = async (texts: readonly string[], options: EmbedOptions = {}): Promise<EmbedResult> => {
  const prepared = prepareTexts(ID, texts);
  if (options.mode === "fixture") return fixtureEmbed(prepared, DIMENSIONS);
  const env = getVoyageEnv();
  if (!env) return fixtureEmbed(prepared, DIMENSIONS);
  if (prepared.length === 0) return { vectors: [], usage: { tokens: 0, estimated: false }, mode: "live" };

  const vectors: number[][] = [];
  let tokens = 0;
  // Sequential batches: a scout run sends ≤ 60 items, so this is one request in practice.
  for (const batch of chunk(prepared, VOYAGE_BATCH_MAX)) {
    const result = await embedBatch(batch, env.VOYAGE_API_KEY, options);
    vectors.push(...result.vectors);
    tokens += result.tokens;
  }
  return { vectors, usage: { tokens, estimated: false }, mode: "live" };
};

export const voyageProvider: EmbeddingProvider = { id: ID, model: MODEL, dimensions: DIMENSIONS, embed };
