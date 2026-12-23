import { z } from "zod";
import { getSupabaseEnv } from "@/lib/env";
import type { EmbedOptions, EmbeddingProvider, EmbedResult } from "@/lib/embeddings/embedding-provider";
import { EmbeddingError } from "@/lib/embeddings/embedding-error";
import { chunk, estimateTokens, prepareTexts } from "@/lib/embeddings/embedding-input";
import { fixtureEmbed } from "@/lib/embeddings/fixture-embed";
import { postJson } from "@/lib/embeddings/post-json";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODELS } from "@/lib/embeddings/providers";

// gte-small embeddings from the Supabase Edge Function `embed` (supabase/functions/embed). Free on
// the Edge Function tier; tokens are estimated (the function reports none). No Supabase env →
// fixture vectors. Locally the function answers only while `supabase functions serve embed` (or the
// local stack's edge runtime) runs.

export const SUPABASE_GTE_PATH = "/functions/v1/embed";
// Cold starts load the model, so the first call can take a few seconds.
export const SUPABASE_GTE_TIMEOUT_MS = 15_000;
// Must match MAX_INPUTS in supabase/functions/embed/index.ts.
export const SUPABASE_GTE_BATCH_MAX = 64;

const ID = "supabase_gte";
const MODEL = EMBEDDING_MODELS.supabase_gte;
const DIMENSIONS = EMBEDDING_DIMENSIONS.supabase_gte;

const responseSchema = z.object({ embeddings: z.array(z.array(z.number()).length(DIMENSIONS)) });

const embedBatch = async (texts: string[], baseUrl: string, key: string, options: EmbedOptions): Promise<number[][]> => {
  const json = await postJson({
    provider: ID,
    url: `${baseUrl.replace(/\/+$/, "")}${SUPABASE_GTE_PATH}`,
    headers: { authorization: `Bearer ${key}`, apikey: key },
    body: { input: texts },
    timeoutMs: options.timeoutMs ?? SUPABASE_GTE_TIMEOUT_MS,
    fetch: options.fetch,
  });
  const parsed = responseSchema.safeParse(json);
  if (!parsed.success) {
    throw new EmbeddingError(ID, "invalid_response", parsed.error.issues[0]?.message ?? "unexpected shape");
  }
  if (parsed.data.embeddings.length !== texts.length) {
    throw new EmbeddingError(ID, "invalid_response", `expected ${texts.length} embeddings, got ${parsed.data.embeddings.length}`);
  }
  return parsed.data.embeddings;
};

const embed = async (texts: readonly string[], options: EmbedOptions = {}): Promise<EmbedResult> => {
  const prepared = prepareTexts(ID, texts);
  if (options.mode === "fixture") return fixtureEmbed(prepared, DIMENSIONS);
  const env = getSupabaseEnv();
  if (!env) return fixtureEmbed(prepared, DIMENSIONS);
  if (prepared.length === 0) return { vectors: [], usage: { tokens: 0, estimated: true }, mode: "live" };

  // Service role key when present (tasks), else the anon key: both are JWTs the function accepts.
  const key = env.SUPABASE_SERVICE_ROLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const vectors: number[][] = [];
  for (const batch of chunk(prepared, SUPABASE_GTE_BATCH_MAX)) {
    vectors.push(...(await embedBatch(batch, env.NEXT_PUBLIC_SUPABASE_URL, key, options)));
  }
  return { vectors, usage: { tokens: estimateTokens(prepared), estimated: true }, mode: "live" };
};

export const supabaseGteProvider: EmbeddingProvider = { id: ID, model: MODEL, dimensions: DIMENSIONS, embed };
