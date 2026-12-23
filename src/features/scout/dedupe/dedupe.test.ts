import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { basicDedupe } from "@/features/scout/dedupe/basic-dedupe";
import { cosineSimilarity } from "@/features/scout/dedupe/cosine-similarity";
import { dedupeItems } from "@/features/scout/dedupe/dedupe-items";
import type { DedupeDeps, DedupeItemsResult } from "@/features/scout/dedupe/dedupe-items";
import { DEDUPE_STRATEGY_OPTIONS, dedupeStrategyOption } from "@/features/scout/dedupe/dedupe-strategy-options";
import { DEDUPE_THRESHOLDS } from "@/features/scout/dedupe/dedupe-thresholds";
import { itemEmbeddingText } from "@/features/scout/dedupe/item-embedding-text";
import { mapWithConcurrency } from "@/features/scout/dedupe/map-with-concurrency";
import { DEDUPE_STRATEGY_IDS } from "@/features/scout/strategies";
import type { FindSimilarTopicsInput, SimilarTopic } from "@/lib/db/topics";
import type { EmbeddingFetch } from "@/lib/embeddings/embedding-provider";
import { fixtureVector } from "@/lib/embeddings/fixture-vectors";
import { EMBEDDING_DIMENSIONS } from "@/lib/embeddings/providers";
import type { DedupeProvider } from "@/lib/embeddings/providers";
import { fetchAllSources } from "@/lib/sources/fetch-all-sources";
import type { SourceItem } from "@/lib/sources/source-item";
import { getMemoryUsageSink } from "@/lib/usage/record-usage";

// Dedupe strategies (spec 004 slice 3) on the slice 2 fixture feeds. No DB (past-topic lookups are
// an in-memory fake over fixture vectors) and no network (global fetch throws).

const NOW = new Date("2026-12-23T12:00:00Z");
const BRAND_ID = "3d0c5a8e-7b1f-4c2a-9e6d-1f2a3b4c5d6e";
const JOB_ID = "0b6f3a52-1c3e-4d7a-9e1f-5a2b8c4d6e70";
const OWNER_ID = "6f1c1d1e-9a43-4b8e-8f43-2b7f3c0e9a11";
const ENV_VARS = ["VOYAGE_API_KEY", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"];

const CALMISU_SOURCES = {
  rss: [
    "https://www.psychologytoday.com/us/front/feed",
    "https://greatergood.berkeley.edu/site/rss/articles",
    "https://news.google.com/rss/search?q=stress+anxiety+self-care&hl=en-US&gl=US&ceid=US:en",
  ],
  subreddits: ["Anxiety", "selfcare", "Mindfulness"],
  queries: ["new research stress relief habits", "simple anxiety coping techniques"],
};

const globalFetch = vi.fn(async () => {
  throw new Error("network is not allowed in tests");
});

let items: SourceItem[] = [];

const byTitle = (start: string): SourceItem => {
  const item = items.find((candidate) => candidate.title.startsWith(start));
  if (!item) throw new Error(`fixture item "${start}" not found`);
  return item;
};

// Past topics stored with a provider's embedding; the fake lookup mirrors match_brand_topics().
type StoredTopic = { id: string; provider: DedupeProvider; embedding: number[] };

const fakeLookup = (stored: readonly StoredTopic[]) => {
  const findSimilarTopics = vi.fn(async (input: FindSimilarTopicsInput): Promise<SimilarTopic[]> =>
    stored
      .filter((topic) => topic.provider === input.provider)
      .map((topic) => ({ topicId: topic.id, similarity: cosineSimilarity(topic.embedding, input.embedding) }))
      .filter((match) => match.similarity >= input.threshold)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, input.limit ?? 5),
  );
  return findSimilarTopics;
};

const storedTopic = (id: string, provider: DedupeProvider, text: string): StoredTopic => ({
  id,
  provider,
  embedding: fixtureVector(text, EMBEDDING_DIMENSIONS[provider]),
});

const keptTitles = (result: DedupeItemsResult): string[] => result.kept.map((entry) => entry.item.title);
const droppedOf = (result: DedupeItemsResult, title: string) => result.dropped.find((entry) => entry.item.title === title);

beforeAll(async () => {
  items = (await fetchAllSources(CALMISU_SOURCES, { languages: ["en"], now: NOW, mode: "fixture" })).items;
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
});

describe("strategy options and thresholds", () => {
  it("label every strategy with a one-line hint", () => {
    expect(DEDUPE_STRATEGY_OPTIONS.map((option) => option.id)).toEqual([...DEDUPE_STRATEGY_IDS]);
    expect(dedupeStrategyOption("basic")).toEqual({ id: "basic", label: "Basic", hint: "Links and titles — free" });
    expect(dedupeStrategyOption("voyage").hint).toBe("Voyage embeddings — catches reworded repeats");
    expect(dedupeStrategyOption("supabase_gte").hint).toBe("Supabase gte-small — free, catches reworded repeats");
    expect(DEDUPE_THRESHOLDS).toEqual({ voyage: 0.88, supabase_gte: 0.9 });
  });
});

describe("helpers", () => {
  it("cosineSimilarity: 1 for the same direction, 0 for orthogonal, -1 for opposite", () => {
    expect(cosineSimilarity([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 12);
    expect(cosineSimilarity([1, 0], [0, 5])).toBe(0);
    expect(cosineSimilarity([1, 1], [-1, -1])).toBeCloseTo(-1, 12);
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
    expect(() => cosineSimilarity([1], [1, 2])).toThrow(RangeError);
  });

  it("itemEmbeddingText: title plus the start of the summary", () => {
    expect(itemEmbeddingText({ title: "  Calm evenings ", summary: "" })).toBe("Calm evenings");
    const long = itemEmbeddingText({ title: "Calm", summary: "x".repeat(500) });
    expect(long).toBe(`Calm. ${"x".repeat(200)}`);
  });

  it("mapWithConcurrency keeps order and caps calls in flight", async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await mapWithConcurrency([1, 2, 3, 4, 5, 6, 7], 3, async (value) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 2));
      inFlight -= 1;
      return value * 10;
    });
    expect(out).toEqual([10, 20, 30, 40, 50, 60, 70]);
    expect(peak).toBe(3);
    expect(await mapWithConcurrency([], 3, async () => 1)).toEqual([]);
  });

  it("basicDedupe is idempotent on its own output and drops in-batch repeats", () => {
    const first = byTitle("Why Your Phone Keeps You Up");
    const copy: SourceItem = { ...first, url: `${first.url}?utm_source=x#top`, title: first.title.toUpperCase() };
    const once = basicDedupe([first, copy], []);
    expect(once.kept).toEqual([first]);
    expect(once.dropped).toEqual([{ item: copy, reason: "url" }]);
    expect(basicDedupe(once.kept, []).kept).toEqual(once.kept);
  });
});

describe("dedupeItems on the slice 2 fixtures", () => {
  // Repeats of past topics in three shapes, plus one in-batch near-duplicate.
  const setup = () => {
    const linkRepeat = byTitle("Why Your Phone Keeps You Up");
    const titleRepeat = byTitle("How to Build a Wind-Down Routine");
    const reworded = byTitle("Short “Micro-Breaks” During the Workday");
    const fresh = byTitle("Three Gratitude Practices");
    const echoSource = byTitle("Holiday Stress: Small Ways");
    // Same story from another outlet: new link, lightly edited headline, same summary.
    const echo: SourceItem = {
      ...echoSource,
      title: "Holiday stress: small ways to make time for rest",
      url: "https://calm-echo.example/holiday-stress-rest",
    };
    const batch = [...items, echo];
    const recent = [
      // Tracking params and `www.` differ; the normalized link matches.
      { title: "Screens and sleep", sourceUrls: [`${linkRepeat.url.replace("https://www.", "https://")}?utm_campaign=rss`] },
      // Same headline, other case and punctuation.
      { title: "how to build a wind down routine that actually sticks!", sourceUrls: [] },
      // Saved earlier under a reworded title (with an embedding); basic can't see it.
      { title: "Short micro-breaks during the workday linked to lower stress", sourceUrls: ["https://elsewhere.example/a"] },
    ];
    const rewordedText = itemEmbeddingText({ title: recent[2]?.title ?? "", summary: reworded.summary });
    const stored = [storedTopic("topic-voyage", "voyage", rewordedText), storedTopic("topic-gte", "supabase_gte", rewordedText)];
    return { linkRepeat, titleRepeat, reworded, fresh, echoSource, echo, batch, recent, stored };
  };

  const run = async (strategy: (typeof DEDUPE_STRATEGY_IDS)[number], deps?: Partial<DedupeDeps>) => {
    const fixture = setup();
    const findSimilarTopics = fakeLookup(fixture.stored);
    const result = await dedupeItems({
      strategy,
      items: fixture.batch,
      recent: fixture.recent,
      brandId: BRAND_ID,
      jobId: JOB_ID,
      ownerId: OWNER_ID,
      deps: { findSimilarTopics, ...deps },
    });
    return { fixture, result, findSimilarTopics };
  };

  it("basic: drops link and title repeats, keeps reworded and new items, no embeddings", async () => {
    const { fixture, result, findSimilarTopics } = await run("basic");

    expect(droppedOf(result, fixture.linkRepeat.title)).toEqual({ item: fixture.linkRepeat, reason: "url" });
    expect(droppedOf(result, fixture.titleRepeat.title)).toEqual({ item: fixture.titleRepeat, reason: "title" });
    expect(keptTitles(result)).toEqual(expect.arrayContaining([fixture.fresh.title, fixture.reworded.title, fixture.echo.title]));
    expect(result.kept.every((entry) => entry.embedding === null)).toBe(true);
    expect(result.dropped).toHaveLength(2);
    expect(result.stats).toEqual({ afterBasic: fixture.batch.length - 2, afterEmbedding: null });
    expect(result.embedding).toBeNull();
    expect(result.ms).toBeGreaterThanOrEqual(0);
    expect(findSimilarTopics).not.toHaveBeenCalled();
    expect(getMemoryUsageSink().events).toHaveLength(0);
  });

  for (const provider of ["voyage", "supabase_gte"] as const) {
    it(`${provider}: basic first, then drops a reworded past topic and an in-batch near-duplicate, keeps new items`, async () => {
      const { fixture, result, findSimilarTopics } = await run(provider);

      expect(droppedOf(result, fixture.linkRepeat.title)?.reason).toBe("url");
      expect(droppedOf(result, fixture.titleRepeat.title)?.reason).toBe("title");
      expect(droppedOf(result, fixture.reworded.title)).toMatchObject({ reason: "similar_topic", similarity: expect.any(Number) });
      expect(droppedOf(result, fixture.reworded.title)?.similarity).toBeGreaterThanOrEqual(DEDUPE_THRESHOLDS[provider]);
      // The original stays (first wins); the echo goes.
      expect(droppedOf(result, fixture.echo.title)).toMatchObject({ reason: "similar_item" });
      expect(keptTitles(result)).toEqual(expect.arrayContaining([fixture.fresh.title, fixture.echoSource.title]));
      expect(keptTitles(result)).not.toContain(fixture.echo.title);

      const afterBasic = fixture.batch.length - 2;
      expect(result.stats).toEqual({ afterBasic, afterEmbedding: afterBasic - 2 });
      expect(result.kept.length + result.dropped.length).toBe(fixture.batch.length);
      for (const entry of result.kept) {
        expect(entry.embedding).toEqual(fixtureVector(itemEmbeddingText(entry.item), EMBEDDING_DIMENSIONS[provider]));
      }
      expect(result.embedding).toMatchObject({ provider, mode: "fixture", threshold: DEDUPE_THRESHOLDS[provider] });

      // One lookup per item left after basic, against this brand and provider only.
      expect(findSimilarTopics).toHaveBeenCalledTimes(afterBasic);
      expect(findSimilarTopics.mock.calls.every(([input]) => input.brandId === BRAND_ID && input.provider === provider)).toBe(true);

      // One embedding call → one usage event.
      const events = getMemoryUsageSink().events;
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        jobId: JOB_ID,
        provider: provider === "voyage" ? "voyage" : "supabase",
        units: { texts: afterBasic, mode: "fixture" },
      });
      expect(globalFetch).not.toHaveBeenCalled();
    });
  }

  it("a threshold override changes what counts as a repeat", async () => {
    const fixture = setup();
    const result = await dedupeItems({
      strategy: "voyage",
      items: fixture.batch,
      recent: fixture.recent,
      brandId: BRAND_ID,
      jobId: JOB_ID,
      ownerId: OWNER_ID,
      threshold: 0.999,
      deps: { findSimilarTopics: fakeLookup(fixture.stored) },
    });
    expect(keptTitles(result)).toEqual(expect.arrayContaining([fixture.reworded.title, fixture.echo.title]));
    expect(result.embedding?.threshold).toBe(0.999);
  });

  it("skips the embedding call when basic leaves nothing", async () => {
    const only = byTitle("Three Gratitude Practices");
    const findSimilarTopics = fakeLookup([]);
    const result = await dedupeItems({
      strategy: "supabase_gte",
      items: [only],
      recent: [{ title: only.title, sourceUrls: [] }],
      brandId: BRAND_ID,
      jobId: JOB_ID,
      ownerId: OWNER_ID,
      deps: { findSimilarTopics },
    });
    expect(result.kept).toEqual([]);
    expect(result.stats).toEqual({ afterBasic: 0, afterEmbedding: 0 });
    expect(findSimilarTopics).not.toHaveBeenCalled();
    expect(getMemoryUsageSink().events).toHaveLength(0);
  });

  it("live voyage goes through the injected fetch only", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "pa-test");
    const injected = vi.fn<EmbeddingFetch>(async (_url, init) => {
      const body: unknown = typeof init.body === "string" ? JSON.parse(init.body) : null;
      const input = typeof body === "object" && body !== null && "input" in body && Array.isArray(body.input) ? body.input : [];
      const data = input.map((text: unknown, index: number) => ({ embedding: fixtureVector(String(text), 512), index }));
      return new Response(JSON.stringify({ data, usage: { total_tokens: 900 } }), { status: 200 });
    });
    const { fixture, result } = await run("voyage", { fetch: injected });

    expect(injected).toHaveBeenCalledOnce();
    expect(globalFetch).not.toHaveBeenCalled();
    expect(result.embedding).toMatchObject({ mode: "live", tokens: 900 });
    expect(droppedOf(result, fixture.reworded.title)?.reason).toBe("similar_topic");
    expect(getMemoryUsageSink().events).toHaveLength(1);
  });
});
