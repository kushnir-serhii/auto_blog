import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createJob } from "@/lib/db/jobs";
import { createLocalServiceClient, getLocalDbConfig, isLocalDbReachable } from "@/lib/db/test-utils/local-db";
import { createTestUser, deleteTestUsers } from "@/lib/db/test-utils/test-users";
import type { TestUser } from "@/lib/db/test-utils/test-users";
import { embedWithUsage } from "@/lib/embeddings/embed-with-usage";
import { EmbeddingError } from "@/lib/embeddings/embedding-error";
import type { EmbeddingFetch } from "@/lib/embeddings/embedding-provider";
import { fixtureVector } from "@/lib/embeddings/fixture-vectors";
import { EMBEDDING_PROVIDERS, getEmbeddingProvider } from "@/lib/embeddings/get-embedding-provider";
import { EMBEDDING_DIMENSIONS, EMBEDDING_MODELS } from "@/lib/embeddings/providers";
import { SUPABASE_GTE_BATCH_MAX, supabaseGteProvider } from "@/lib/embeddings/supabase-gte";
import { VOYAGE_BATCH_MAX, VOYAGE_URL, voyageProvider } from "@/lib/embeddings/voyage";
import { getVoyageEnv } from "@/lib/env";
import { cosineSimilarity } from "@/features/scout/dedupe/cosine-similarity";
import { embeddingCostUsd, usdToCoins } from "@/lib/usage/cost";
import { getMemoryUsageSink, setUsageSink } from "@/lib/usage/record-usage";
import { SupabaseUsageSink } from "@/lib/usage/supabase-usage-sink";

// Embedding clients (Voyage, Supabase gte-small), fixture vectors and embedWithUsage (spec 004
// slice 3). No network: live mode runs on an injected fetch, the global fetch throws.

const OWNER_ID = "6f1c1d1e-9a43-4b8e-8f43-2b7f3c0e9a11";
const JOB_ID = "0b6f3a52-1c3e-4d7a-9e1f-5a2b8c4d6e70";
const SUPABASE_URL = "http://127.0.0.1:55321";
const ENV_VARS = ["VOYAGE_API_KEY", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"];

const unit = (dimensions: number, seed: number): number[] => fixtureVector(`vector ${seed}`, dimensions);

type Call = { url: string; init: RequestInit; body: unknown };

// A fetch stand-in that records each call and answers with `respond(body)`.
const fakeFetch = (respond: (body: unknown, call: number) => Response | Promise<Response>) => {
  const calls: Call[] = [];
  const fetch: EmbeddingFetch = async (url, init) => {
    const body: unknown = typeof init.body === "string" ? JSON.parse(init.body) : null;
    calls.push({ url, init, body });
    return respond(body, calls.length - 1);
  };
  return { fetch: vi.fn(fetch), calls };
};

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const inputOf = (body: unknown): string[] => {
  if (typeof body === "object" && body !== null && "input" in body && Array.isArray(body.input)) {
    return body.input.filter((text): text is string => typeof text === "string");
  }
  throw new Error("request body has no input");
};

const voyageAnswer = (tokens = 42) => (body: unknown) =>
  jsonResponse({
    object: "list",
    // Reversed on purpose: the client must order by `index`.
    data: inputOf(body)
      .map((text, index) => ({ object: "embedding", embedding: fixtureVector(text, 512), index }))
      .reverse(),
    model: "voyage-3.5-lite",
    usage: { total_tokens: tokens },
  });

const gteAnswer = (body: unknown) => jsonResponse({ embeddings: inputOf(body).map((text) => fixtureVector(text, 384)) });

const headerOf = (init: RequestInit, name: string): string | null => new Headers(init.headers).get(name);

const globalFetch = vi.fn(async () => {
  throw new Error("network is not allowed in tests");
});

beforeEach(() => {
  for (const name of ENV_VARS) vi.stubEnv(name, "");
  vi.stubGlobal("fetch", globalFetch);
  globalFetch.mockClear();
  getMemoryUsageSink().clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  setUsageSink(getMemoryUsageSink());
});

const stubSupabase = (serviceKey = "service-role-key") => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", SUPABASE_URL);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", serviceKey);
};

describe("providers", () => {
  it("exposes one client per dedupe provider with its model and dimensions", () => {
    expect(getEmbeddingProvider("voyage")).toBe(voyageProvider);
    expect(getEmbeddingProvider("supabase_gte")).toBe(supabaseGteProvider);
    for (const provider of Object.values(EMBEDDING_PROVIDERS)) {
      expect(provider.dimensions).toBe(EMBEDDING_DIMENSIONS[provider.id]);
      expect(provider.model).toBe(EMBEDDING_MODELS[provider.id]);
    }
    expect(voyageProvider.model).toBe("voyage-3.5-lite");
    expect(supabaseGteProvider.model).toBe("gte-small");
  });

  it("reads VOYAGE_API_KEY lazily; empty means not configured", () => {
    expect(getVoyageEnv()).toBeNull();
    vi.stubEnv("VOYAGE_API_KEY", "pa-test");
    expect(getVoyageEnv()).toEqual({ VOYAGE_API_KEY: "pa-test" });
  });
});

describe("voyage client (mocked fetch)", () => {
  beforeEach(() => vi.stubEnv("VOYAGE_API_KEY", "pa-test"));

  it("posts the documented request and returns vectors in input order with real tokens", async () => {
    const { fetch, calls } = fakeFetch(voyageAnswer(42));
    const result = await voyageProvider.embed(["first text", "second text"], { fetch });

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe(VOYAGE_URL);
    expect(call?.init.method).toBe("POST");
    expect(call && headerOf(call.init, "authorization")).toBe("Bearer pa-test");
    expect(call && headerOf(call.init, "content-type")).toBe("application/json");
    expect(call?.init.signal).toBeInstanceOf(AbortSignal);
    expect(call?.body).toEqual({
      input: ["first text", "second text"],
      model: "voyage-3.5-lite",
      output_dimension: 512,
      input_type: "document",
    });
    expect(result.mode).toBe("live");
    expect(result.usage).toEqual({ tokens: 42, estimated: false });
    expect(result.vectors).toEqual([fixtureVector("first text", 512), fixtureVector("second text", 512)]);
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it(`splits more than ${VOYAGE_BATCH_MAX} texts into batches and sums the tokens`, async () => {
    const { fetch, calls } = fakeFetch(voyageAnswer(10));
    const texts = Array.from({ length: VOYAGE_BATCH_MAX + 2 }, (_, index) => `text ${index}`);
    const result = await voyageProvider.embed(texts, { fetch });

    expect(calls.map((call) => inputOf(call.body).length)).toEqual([VOYAGE_BATCH_MAX, 2]);
    expect(result.vectors).toHaveLength(texts.length);
    expect(result.vectors[VOYAGE_BATCH_MAX + 1]).toEqual(fixtureVector(`text ${VOYAGE_BATCH_MAX + 1}`, 512));
    expect(result.usage.tokens).toBe(20);
  });

  it("throws a typed error on a bad response, an HTTP error, non-JSON and a timeout", async () => {
    const wrongDims = fakeFetch(() => jsonResponse({ data: [{ embedding: [0.1, 0.2], index: 0 }], usage: { total_tokens: 1 } }));
    await expect(voyageProvider.embed(["a"], { fetch: wrongDims.fetch })).rejects.toMatchObject({
      name: "EmbeddingError",
      provider: "voyage",
      kind: "invalid_response",
    });

    const missing = fakeFetch(() => jsonResponse({ data: [], usage: { total_tokens: 0 } }));
    await expect(voyageProvider.embed(["a"], { fetch: missing.fetch })).rejects.toMatchObject({ kind: "invalid_response" });

    const unauthorized = fakeFetch(() => jsonResponse({ detail: "bad key" }, 401));
    await expect(voyageProvider.embed(["a"], { fetch: unauthorized.fetch })).rejects.toMatchObject({ kind: "http", status: 401 });

    const html = fakeFetch(() => new Response("<html>oops</html>", { status: 200 }));
    await expect(voyageProvider.embed(["a"], { fetch: html.fetch })).rejects.toMatchObject({ kind: "invalid_response" });

    const hanging: EmbeddingFetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
    await expect(voyageProvider.embed(["a"], { fetch: hanging, timeoutMs: 20 })).rejects.toMatchObject({ kind: "timeout" });
  });

  it("rejects empty texts before any request", async () => {
    const { fetch } = fakeFetch(voyageAnswer());
    await expect(voyageProvider.embed(["ok", "  "], { fetch })).rejects.toBeInstanceOf(EmbeddingError);
    await expect(voyageProvider.embed(["  "], { fetch })).rejects.toMatchObject({ kind: "invalid_input" });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("supabase gte client (mocked fetch)", () => {
  it("posts { input } to the embed Edge Function with the service role key", async () => {
    stubSupabase();
    const { fetch, calls } = fakeFetch(gteAnswer);
    const result = await supabaseGteProvider.embed(["calm evening", "busy morning"], { fetch });

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call?.url).toBe(`${SUPABASE_URL}/functions/v1/embed`);
    expect(call?.init.method).toBe("POST");
    expect(call && headerOf(call.init, "authorization")).toBe("Bearer service-role-key");
    expect(call?.body).toEqual({ input: ["calm evening", "busy morning"] });
    expect(result.mode).toBe("live");
    expect(result.vectors.map((vector) => vector.length)).toEqual([384, 384]);
    // The function reports no usage: tokens are estimated (chars / 4).
    expect(result.usage).toEqual({ tokens: 3 + 3, estimated: true });
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it(`falls back to the anon key and batches by ${SUPABASE_GTE_BATCH_MAX}`, async () => {
    stubSupabase("");
    const { fetch, calls } = fakeFetch(gteAnswer);
    const texts = Array.from({ length: SUPABASE_GTE_BATCH_MAX + 1 }, (_, index) => `text ${index}`);
    const result = await supabaseGteProvider.embed(texts, { fetch });

    expect(calls.map((call) => inputOf(call.body).length)).toEqual([SUPABASE_GTE_BATCH_MAX, 1]);
    expect(calls[0] && headerOf(calls[0].init, "authorization")).toBe("Bearer anon-key");
    expect(result.vectors).toHaveLength(texts.length);
  });

  it("throws a typed error on a bad response", async () => {
    stubSupabase();
    const wrongDims = fakeFetch(() => jsonResponse({ embeddings: [unit(512, 1)] }));
    await expect(supabaseGteProvider.embed(["a"], { fetch: wrongDims.fetch })).rejects.toMatchObject({
      name: "EmbeddingError",
      provider: "supabase_gte",
      kind: "invalid_response",
    });
    const short = fakeFetch(() => jsonResponse({ embeddings: [unit(384, 1)] }));
    await expect(supabaseGteProvider.embed(["a", "b"], { fetch: short.fetch })).rejects.toMatchObject({ kind: "invalid_response" });
    const notServed = fakeFetch(() => jsonResponse({ error: "function not found" }, 404));
    await expect(supabaseGteProvider.embed(["a"], { fetch: notServed.fetch })).rejects.toMatchObject({ kind: "http", status: 404 });
  });
});

describe("fixture vectors", () => {
  const sim = (a: string, b: string, dimensions = 512): number =>
    cosineSimilarity(fixtureVector(a, dimensions), fixtureVector(b, dimensions));

  it("run without env and never fetch", async () => {
    const { fetch } = fakeFetch(voyageAnswer());
    const voyage = await voyageProvider.embed(["calm evening"], { fetch });
    const gte = await supabaseGteProvider.embed(["calm evening"], { fetch });

    expect(voyage.mode).toBe("fixture");
    expect(gte.mode).toBe("fixture");
    expect(voyage.vectors[0]).toHaveLength(512);
    expect(gte.vectors[0]).toHaveLength(384);
    expect(voyage.usage).toEqual({ tokens: 3, estimated: true });
    expect(fetch).not.toHaveBeenCalled();
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it("are deterministic and unit length", () => {
    const vector = fixtureVector("How to build a wind-down routine", 384);
    expect(fixtureVector("How to build a wind-down routine", 384)).toEqual(vector);
    expect(Math.hypot(...vector)).toBeCloseTo(1, 10);
    expect(Math.hypot(...fixtureVector("?!", 512))).toBeCloseTo(1, 10);
  });

  it("same text → 1, unrelated → low, reworded near-duplicate (slice 2 fixtures) → noticeably higher", () => {
    const microBreaks = "Short “Micro-Breaks” During the Workday Linked to Lower Stress, Survey Finds";
    const reworded = "Five-minute breaks may ease work stress, new survey suggests";
    const unrelated = "Browser vendors agree on a common API for on-device AI models";

    for (const dimensions of [512, 384]) {
      expect(sim(microBreaks, microBreaks, dimensions)).toBeCloseTo(1, 10);
      expect(sim(microBreaks, unrelated, dimensions)).toBeLessThan(0.5);
      expect(sim(microBreaks, reworded, dimensions)).toBeGreaterThan(sim(microBreaks, unrelated, dimensions) + 0.2);
    }
    // Same headline, different case and punctuation (wellness feed vs Google News fixture).
    expect(sim("How to Build a Wind-Down Routine That Actually Sticks", "How to build a wind-down routine that actually sticks")).toBeCloseTo(1, 10);
    expect(sim("Why Your Phone Keeps You Up: The Bedtime Scrolling Loop", "Bedtime scrolling and sleep: what researchers are learning")).toBeGreaterThan(
      sim("Why Your Phone Keeps You Up: The Bedtime Scrolling Loop", unrelated) + 0.2,
    );
  });
});

describe("embeddingCostUsd (docs/coins-and-costs.md prices)", () => {
  it("voyage-3.5-lite = $0.02 / 1M tokens, gte-small = $0", () => {
    expect(embeddingCostUsd({ model: "voyage-3.5-lite", tokens: 1_000_000 })).toBe(0.02);
    expect(embeddingCostUsd({ model: "voyage-3.5-lite", tokens: 2_000 })).toBe(0.00004);
    expect(embeddingCostUsd({ model: "gte-small", tokens: 1_000_000 })).toBe(0);
  });
});

describe("embedWithUsage", () => {
  it("records exactly one voyage usage event per call (fixture mode)", async () => {
    const result = await embedWithUsage({ jobId: JOB_ID, ownerId: OWNER_ID, provider: "voyage", texts: ["calm evening", "busy morning"] });
    const events = getMemoryUsageSink().events;

    expect(result.vectors).toHaveLength(2);
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      jobId: JOB_ID,
      ownerId: OWNER_ID,
      provider: "voyage",
      model: "voyage-3.5-lite",
      units: { inputTokens: 6, tokensEstimated: true, texts: 2, dimensions: 512, task: "dedupe", mode: "fixture" },
      costUsd: embeddingCostUsd({ model: "voyage-3.5-lite", tokens: 6 }),
    });
    expect(result.coins).toBe(usdToCoins(result.costUsd));
  });

  it("prices a live voyage call from the API's total_tokens", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "pa-test");
    const { fetch } = fakeFetch(voyageAnswer(1_000_000));
    const result = await embedWithUsage({ jobId: JOB_ID, ownerId: OWNER_ID, provider: "voyage", texts: ["a", "b"], fetch });

    expect(result).toMatchObject({ mode: "live", tokens: 1_000_000, costUsd: 0.02, coins: 6 });
    expect(getMemoryUsageSink().events).toEqual([
      expect.objectContaining({ provider: "voyage", costUsd: 0.02, units: expect.objectContaining({ inputTokens: 1_000_000, mode: "live" }) }),
    ]);
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it("logs gte calls as provider supabase with cost 0 and their units", async () => {
    stubSupabase();
    const { fetch } = fakeFetch(gteAnswer);
    const result = await embedWithUsage({ jobId: JOB_ID, ownerId: OWNER_ID, provider: "supabase_gte", texts: ["calm evening"], fetch });

    expect(result).toMatchObject({ mode: "live", costUsd: 0, coins: 0 });
    expect(getMemoryUsageSink().events).toEqual([
      {
        jobId: JOB_ID,
        ownerId: OWNER_ID,
        provider: "supabase",
        model: "gte-small",
        units: { inputTokens: 3, tokensEstimated: true, texts: 1, dimensions: 384, task: "dedupe", mode: "live" },
        costUsd: 0,
      },
    ]);
  });

  it("makes no call and records nothing for an empty list", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "pa-test");
    const { fetch } = fakeFetch(voyageAnswer());
    const result = await embedWithUsage({ jobId: JOB_ID, ownerId: OWNER_ID, provider: "voyage", texts: [], fetch });

    expect(result).toMatchObject({ vectors: [], mode: null, costUsd: 0 });
    expect(fetch).not.toHaveBeenCalled();
    expect(getMemoryUsageSink().events).toHaveLength(0);
  });

  it("records nothing when the call fails", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "pa-test");
    const { fetch } = fakeFetch(() => jsonResponse({ detail: "rate limited" }, 429));
    await expect(embedWithUsage({ jobId: JOB_ID, ownerId: OWNER_ID, provider: "voyage", texts: ["a"], fetch })).rejects.toMatchObject({
      kind: "http",
      status: 429,
    });
    expect(getMemoryUsageSink().events).toHaveLength(0);
  });
});

// usage_events on the local Supabase stack (`pnpm db:start`); skipped when it isn't reachable.
const config = getLocalDbConfig();
const reachable = await isLocalDbReachable(config);

describe.skipIf(!reachable)("embedWithUsage on the local DB", () => {
  const service = createLocalServiceClient(config);
  let user: TestUser | undefined;

  beforeAll(async () => {
    // Runs before the per-test fetch stub, so the local auth API is reached with the real fetch.
    user = await createTestUser(service, config, "embeddings");
  }, 30_000);

  afterAll(async () => {
    await deleteTestUsers(service, [user]);
  }, 30_000);

  it("one voyage call writes exactly one usage_events row linked to its job", async () => {
    // The local Supabase client talks to 127.0.0.1 through the real fetch.
    vi.unstubAllGlobals();
    if (!user) throw new Error("user not set up");
    setUsageSink(new SupabaseUsageSink(service));
    const job = await createJob(service, { ownerId: user.id, kind: "scout", estCoins: 5 });

    const result = await embedWithUsage({ jobId: job.id, ownerId: user.id, provider: "voyage", texts: ["calm evening", "busy morning"] });

    const { data, error } = await service
      .from("usage_events")
      .select("job_id, owner_id, provider, model, cost_usd, coins, units")
      .eq("job_id", job.id);
    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    expect(data?.[0]).toMatchObject({
      job_id: job.id,
      owner_id: user.id,
      provider: "voyage",
      model: "voyage-3.5-lite",
      cost_usd: result.costUsd,
      coins: usdToCoins(result.costUsd),
      units: { mode: "fixture", task: "dedupe", texts: 2, dimensions: 512 },
    });
  });
});
