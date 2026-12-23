// Supabase Edge Function `embed` (spec 004): gte-small sentence embeddings for the `supabase_gte`
// dedupe strategy. Deno runtime, built-in `Supabase.ai` (no model download, no extra deps).
// POST { input: string[] } (1–64 texts, each 1–2000 chars) → { embeddings: number[][] } (384 dims,
// mean-pooled, unit length). Called by src/lib/embeddings/supabase-gte.ts with the service role
// (or anon) key; JWT verification stays on (default).
// Deploy (owner only): `supabase functions deploy embed`. Local: `supabase functions serve embed`.
// Excluded from the app's tsconfig and ESLint (Deno globals); limits mirror the Node client.

// Types for the `Supabase.ai` global of the edge runtime.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const MAX_INPUTS = 64;
const MAX_CHARS = 2000;

const session = new Supabase.ai.Session("gte-small");

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const readInput = (body: unknown): string[] | string => {
  if (typeof body !== "object" || body === null || !("input" in body)) return "body must be { input: string[] }";
  const input: unknown = body.input;
  if (!Array.isArray(input) || input.length < 1 || input.length > MAX_INPUTS) {
    return `input must be an array of 1-${MAX_INPUTS} strings`;
  }
  const texts: string[] = [];
  for (const text of input) {
    if (typeof text !== "string" || text.trim() === "" || text.length > MAX_CHARS) {
      return `each input must be a non-empty string of at most ${MAX_CHARS} characters`;
    }
    texts.push(text);
  }
  return texts;
};

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "method not allowed" }, 405);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  const input = readInput(body);
  if (typeof input === "string") return json({ error: input }, 400);

  try {
    const embeddings: number[][] = [];
    for (const text of input) {
      const vector = await session.run(text, { mean_pool: true, normalize: true });
      // Cast: session.run is typed `unknown`; gte-small returns a number array (Float32Array-like).
      embeddings.push(Array.from(vector as ArrayLike<number>));
    }
    return json({ embeddings });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "embedding failed" }, 500);
  }
});
