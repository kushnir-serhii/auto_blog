import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import type { ScoutRunStatsInput } from "@/features/scout/run-stats";
import { createJob } from "@/lib/db/jobs";
import { getScoutBrand, listActiveSchedules, ScoutDbError, setJobResult } from "@/lib/db/scout-tasks";
import {
  createLocalAnonClient,
  createLocalServiceClient,
  getLocalDbConfig,
  isLocalDbReachable,
} from "@/lib/db/test-utils/local-db";
import type { LocalDbClient } from "@/lib/db/test-utils/local-db";
import { createTestUser, deleteTestUsers } from "@/lib/db/test-utils/test-users";
import type { TestUser } from "@/lib/db/test-utils/test-users";
import { findSimilarTopics, insertTopics, recentTopics, saveTopicEmbeddings } from "@/lib/db/topics";
import type { NewTopic } from "@/lib/db/topics";
import { EMBEDDING_DIMENSIONS } from "@/lib/embeddings/providers";

// Topic Scout schema and data layer (004 slice 1): topics + embeddings, similarity lookup, schedule
// columns, run stats and the last-run read. DB suites run against the local Supabase stack and are
// skipped, not failed, when it isn't reachable.

// `server-only` throws outside the react-server condition; Vitest runs plain Node.
vi.mock("server-only", () => ({}));
// No Supabase env in tests: the cookie-bound read reports "not configured".
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => null }));

const { getLastScoutRun, getLastScoutRunFor } = await import("@/lib/db/scout");

const INSUFFICIENT_PRIVILEGE = "42501";
const CHECK_VIOLATION = "23514";
const FOREIGN_KEY_VIOLATION = "23503";
const RAISE_EXCEPTION = "P0001";
const SETUP_TIMEOUT_MS = 30_000;
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const THRESHOLD = 0.9;

// Deterministic test vectors: `base` and its slightly perturbed twin are near-identical (cosine ~1);
// `unrelated` points elsewhere.
const base = (dims: number): number[] => Array.from({ length: dims }, (_, i) => Math.sin(i + 1));
const near = (dims: number): number[] => base(dims).map((value, i) => value + (i % 7 === 0 ? 0.01 : 0));
const unrelated = (dims: number): number[] => Array.from({ length: dims }, (_, i) => Math.cos(i * 3.7 + 2));

const VOYAGE = EMBEDDING_DIMENSIONS.voyage;
const GTE = EMBEDDING_DIMENSIONS.supabase_gte;
const vectorLiteral = (values: number[]): string => `[${values.join(",")}]`;

const at = (ids: string[], index: number): string => {
  const id = ids[index];
  if (!id) throw new Error(`no inserted id at ${index}`);
  return id;
};

const topic = (title: string, url: string): NewTopic => ({
  title,
  angle: `Angle for ${title}`,
  sources: [{ title: `${title} (source)`, url, kind: "rss", ref: "https://example.test/feed.xml" }],
  score: 0.8,
});

const stats: ScoutRunStatsInput = {
  strategy: "voyage",
  fetched: 12,
  afterBasic: 9,
  afterEmbedding: 7,
  scored: 7,
  saved: 2,
  failedSources: [],
  ms: { fetch: 1_200, dedupe: 300, score: 4_000, save: 80, total: 5_600 },
};

describe("topic scout data access without a database", () => {
  const offline = createLocalAnonClient(getLocalDbConfig());

  it("validates input before touching the database", async () => {
    await expect(
      insertTopics(offline, { jobId: "nope", brandId: UNKNOWN_ID, topics: [topic("A", "https://example.test/a")] }),
    ).rejects.toBeInstanceOf(ZodError);
    await expect(
      insertTopics(offline, {
        jobId: UNKNOWN_ID,
        brandId: UNKNOWN_ID,
        topics: [{ ...topic("A", "https://example.test/a"), score: 1.5 }],
      }),
    ).rejects.toBeInstanceOf(ZodError);
    await expect(
      saveTopicEmbeddings(offline, {
        provider: "voyage",
        model: "voyage-3.5-lite",
        rows: [{ topicId: UNKNOWN_ID, brandId: UNKNOWN_ID, embedding: base(GTE) }],
      }),
    ).rejects.toThrow(/512 dimensions/);
    await expect(
      findSimilarTopics(offline, { brandId: UNKNOWN_ID, provider: "supabase_gte", embedding: base(VOYAGE), threshold: 0.9 }),
    ).rejects.toThrow(/384 dimensions/);
    await expect(setJobResult(offline, UNKNOWN_ID, { ...stats, saved: 99 })).rejects.toBeInstanceOf(ZodError);
  });

  it("skips the database for an empty batch", async () => {
    expect(await insertTopics(offline, { jobId: UNKNOWN_ID, brandId: UNKNOWN_ID, topics: [] })).toEqual([]);
    await expect(saveTopicEmbeddings(offline, { provider: "voyage", model: "m", rows: [] })).resolves.toBeUndefined();
  });

  it("reports not_configured without Supabase env and not_found for a malformed id", async () => {
    expect(await getLastScoutRun(UNKNOWN_ID)).toEqual({ status: "not_configured" });
    expect(await getLastScoutRunFor(offline, UNKNOWN_ID, "not-a-uuid")).toEqual({ status: "not_found" });
  });
});

const config = getLocalDbConfig();
const reachable = await isLocalDbReachable(config);

describe.skipIf(!reachable)("topic scout on the local DB", () => {
  const service = createLocalServiceClient(config);
  const anon = createLocalAnonClient(config);

  let userA: TestUser | undefined;
  let userB: TestUser | undefined;
  const need = (user: TestUser | undefined, label: string): TestUser => {
    if (!user) throw new Error(`${label} not set up`);
    return user;
  };
  const a = () => need(userA, "user A");
  const b = () => need(userB, "user B");

  // A's main brand (created through create_brand), A's second brand and B's brand.
  let brandA = "";
  let brandA2 = "";
  let brandB = "";
  let jobA = "";
  let voyageTopic = "";
  let gteTopic = "";
  let otherBrandTopic = "";
  let otherOwnerTopic = "";

  const createBrandAs = async (client: LocalDbClient, name: string): Promise<string> => {
    const { data, error } = await client.rpc("create_brand", {
      p_name: name,
      p_niche_prompt: `niche ${name}`,
      p_voice_prompt: "",
      p_languages: ["uk", "en"],
    });
    if (error) throw new Error(`create_brand ${name}: ${error.message}`);
    return data;
  };

  const insertBrand = async (ownerId: string, name: string): Promise<string> => {
    const { data, error } = await service
      .from("brands")
      .insert({ owner_id: ownerId, name, niche_prompt: `niche ${name}` })
      .select("id")
      .single();
    if (error) throw new Error(`brand ${name}: ${error.message}`);
    return data.id;
  };

  beforeAll(async () => {
    [userA, userB] = await Promise.all([
      createTestUser(service, config, "scout-a"),
      createTestUser(service, config, "scout-b"),
    ]);
    brandA = await createBrandAs(a().client, "Scout A");
    brandA2 = await insertBrand(a().id, "Scout A2");
    brandB = await insertBrand(b().id, "Scout B");
    jobA = (await createJob(service, { ownerId: a().id, brandId: brandA, kind: "scout", estCoins: 5 })).id;

    const ids = await insertTopics(service, {
      jobId: jobA,
      brandId: brandA,
      topics: [topic("Box breathing at work", "https://example.test/box"), topic("Sleep and screens", "https://example.test/sleep")],
    });
    voyageTopic = at(ids, 0);
    gteTopic = at(ids, 1);
    const jobA2 = (await createJob(service, { ownerId: a().id, brandId: brandA2, kind: "scout" })).id;
    otherBrandTopic = at(
      await insertTopics(service, {
        jobId: jobA2,
        brandId: brandA2,
        topics: [topic("Box breathing at work (A2)", "https://example.test/box2")],
      }),
      0,
    );
    const jobB = (await createJob(service, { ownerId: b().id, brandId: brandB, kind: "scout" })).id;
    otherOwnerTopic = at(
      await insertTopics(service, {
        jobId: jobB,
        brandId: brandB,
        topics: [topic("Box breathing at work (B)", "https://example.test/box3")],
      }),
      0,
    );

    await saveTopicEmbeddings(service, {
      provider: "voyage",
      model: "voyage-3.5-lite",
      rows: [{ topicId: voyageTopic, brandId: brandA, embedding: base(VOYAGE) }],
    });
    await saveTopicEmbeddings(service, {
      provider: "supabase_gte",
      model: "gte-small",
      rows: [{ topicId: gteTopic, brandId: brandA, embedding: base(GTE) }],
    });
    // The same vectors in another brand of A and in B's brand: never returned for brand A.
    await saveTopicEmbeddings(service, {
      provider: "voyage",
      model: "voyage-3.5-lite",
      rows: [{ topicId: otherBrandTopic, brandId: brandA2, embedding: base(VOYAGE) }],
    });
    await saveTopicEmbeddings(service, {
      provider: "voyage",
      model: "voyage-3.5-lite",
      rows: [{ topicId: otherOwnerTopic, brandId: brandB, embedding: base(VOYAGE) }],
    });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await deleteTestUsers(service, [userA, userB]);
  }, SETUP_TIMEOUT_MS);

  describe("topics and embeddings", () => {
    it("saves topics with the job id, sources and score", async () => {
      const { data, error } = await service
        .from("topics")
        .select("id, job_id, status, score, sources")
        .eq("id", voyageTopic)
        .single();
      expect(error).toBeNull();
      expect(data).toMatchObject({ id: voyageTopic, job_id: jobA, status: "new", score: 0.8 });
      expect(data?.sources).toEqual([
        {
          title: "Box breathing at work (source)",
          url: "https://example.test/box",
          kind: "rss",
          ref: "https://example.test/feed.xml",
        },
      ]);
    });

    it("finds a near-identical past topic for its provider only, within the brand", async () => {
      const voyage = await findSimilarTopics(service, {
        brandId: brandA,
        provider: "voyage",
        embedding: near(VOYAGE),
        threshold: THRESHOLD,
      });
      expect(voyage.map((row) => row.topicId)).toEqual([voyageTopic]);
      expect(voyage[0]?.similarity).toBeGreaterThan(0.99);

      const gte = await findSimilarTopics(service, {
        brandId: brandA,
        provider: "supabase_gte",
        embedding: near(GTE),
        threshold: THRESHOLD,
      });
      expect(gte.map((row) => row.topicId)).toEqual([gteTopic]);
    });

    it("returns nothing below the threshold", async () => {
      const result = await findSimilarTopics(service, {
        brandId: brandA,
        provider: "voyage",
        embedding: unrelated(VOYAGE),
        threshold: THRESHOLD,
      });
      expect(result).toEqual([]);
    });

    it("rewrites an embedding on a retry instead of failing", async () => {
      await saveTopicEmbeddings(service, {
        provider: "voyage",
        model: "voyage-3.5-lite",
        rows: [{ topicId: voyageTopic, brandId: brandA, embedding: base(VOYAGE) }],
      });
      const { count } = await service
        .from("topic_embeddings")
        .select("topic_id", { count: "exact", head: true })
        .eq("topic_id", voyageTopic);
      expect(count).toBe(1);
    });

    it("rejects a wrong-sized vector and an embedding whose brand isn't its topic's", async () => {
      const wrongSize = await service.from("topic_embeddings").insert({
        topic_id: gteTopic,
        brand_id: brandA,
        provider: "voyage",
        model: "voyage-3.5-lite",
        embedding: vectorLiteral(base(GTE)),
      });
      expect(wrongSize.error?.code).toBe(CHECK_VIOLATION);

      const wrongBrand = await service.from("topic_embeddings").insert({
        topic_id: gteTopic,
        brand_id: brandA2,
        provider: "voyage",
        model: "voyage-3.5-lite",
        embedding: vectorLiteral(base(VOYAGE)),
      });
      expect(wrongBrand.error?.code).toBe(FOREIGN_KEY_VIOLATION);

      const rpc = await service.rpc("match_brand_topics", {
        p_brand: brandA,
        p_provider: "voyage",
        p_embedding: vectorLiteral(base(GTE)),
        p_threshold: THRESHOLD,
      });
      expect(rpc.error).toMatchObject({ code: RAISE_EXCEPTION, message: "invalid_dimensions" });

      const provider = await service.rpc("match_brand_topics", {
        p_brand: brandA,
        p_provider: "openai",
        p_embedding: vectorLiteral(base(VOYAGE)),
        p_threshold: THRESHOLD,
      });
      expect(provider.error).toMatchObject({ code: RAISE_EXCEPTION, message: "invalid_provider" });
    });

    it("lists the brand's recent topics newest first with source URLs", async () => {
      const recent = await recentTopics(service, brandA, 10);
      expect(recent.map((row) => row.id).sort()).toEqual([voyageTopic, gteTopic].sort());
      expect(recent.find((row) => row.id === gteTopic)?.sourceUrls).toEqual(["https://example.test/sleep"]);
      expect(await recentTopics(service, brandA, 1)).toHaveLength(1);
    });
  });

  describe("RLS on topics and embeddings", () => {
    it("lets the owner read their embeddings", async () => {
      const { data, error } = await a().client.from("topic_embeddings").select("topic_id, provider").eq("brand_id", brandA);
      expect(error).toBeNull();
      expect(data).toHaveLength(2);
    });

    it("doesn't let another owner read the topics or embeddings", async () => {
      const topics = await b().client.from("topics").select("id").in("id", [voyageTopic, gteTopic]);
      expect(topics.error).toBeNull();
      expect(topics.data).toEqual([]);

      const embeddings = await b().client.from("topic_embeddings").select("topic_id").eq("brand_id", brandA);
      expect(embeddings.error).toBeNull();
      expect(embeddings.data).toEqual([]);
    });

    it("doesn't let a signed-in user write embeddings or call the lookup", async () => {
      const inserted = await a().client.from("topic_embeddings").insert({
        topic_id: gteTopic,
        brand_id: brandA,
        provider: "voyage",
        model: "voyage-3.5-lite",
        embedding: vectorLiteral(base(VOYAGE)),
      });
      expect(inserted.error?.code).toBe(INSUFFICIENT_PRIVILEGE);

      const deleted = await a().client.from("topic_embeddings").delete().eq("topic_id", voyageTopic);
      expect(deleted.error?.code).toBe(INSUFFICIENT_PRIVILEGE);

      const rpc = await a().client.rpc("match_brand_topics", {
        p_brand: brandA,
        p_provider: "voyage",
        p_embedding: vectorLiteral(base(VOYAGE)),
        p_threshold: THRESHOLD,
      });
      expect(rpc.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
    });

    it("gives anon nothing", async () => {
      const { data, error } = await anon.from("topic_embeddings").select("topic_id");
      expect(error?.code).toBe(INSUFFICIENT_PRIVILEGE);
      expect(data).toBeNull();
    });
  });

  describe("scout schedules", () => {
    it("defaults new schedules to Voyage dedupe, UTC and no run hour", async () => {
      const { data, error } = await service
        .from("scout_schedules")
        .select("dedupe, timezone, run_hour")
        .eq("brand_id", brandA)
        .single();
      expect(error).toBeNull();
      expect(data).toEqual({ dedupe: "voyage", timezone: "UTC", run_hour: null });
    });

    it("rejects an unknown dedupe, a blank time zone and an out-of-range hour", async () => {
      for (const change of [{ dedupe: "openai" }, { timezone: " " }, { run_hour: 24 }]) {
        const { error } = await service.from("scout_schedules").update(change).eq("brand_id", brandA);
        expect(error?.code).toBe(CHECK_VIOLATION);
      }
    });

    it("loads the scout brand with its schedule, languages in stored order", async () => {
      const updated = await service
        .from("scout_schedules")
        .update({
          active: true,
          cron: "0 9 * * *",
          run_hour: 9,
          timezone: "Europe/Kyiv",
          dedupe: "supabase_gte",
          sources: { rss: ["https://example.test/feed.xml"], subreddits: ["Anxiety"], queries: [] },
        })
        .eq("brand_id", brandA);
      expect(updated.error).toBeNull();

      expect(await getScoutBrand(service, brandA)).toEqual({
        id: brandA,
        ownerId: a().id,
        name: "Scout A",
        nichePrompt: "niche Scout A",
        voicePrompt: null,
        languages: ["uk", "en"],
        schedule: {
          cron: "0 9 * * *",
          active: true,
          runHour: 9,
          timezone: "Europe/Kyiv",
          dedupe: "supabase_gte",
          sources: { rss: ["https://example.test/feed.xml"], subreddits: ["Anxiety"], queries: [] },
        },
      });
      expect((await getScoutBrand(service, brandA2))?.schedule).toBeNull();
      expect(await getScoutBrand(service, UNKNOWN_ID)).toBeNull();
    });

    it("lists active schedules only", async () => {
      const brandB2 = await createBrandAs(b().client, "Scout B2");
      const schedules = await listActiveSchedules(service);
      const own = schedules.filter((row) => [brandA, brandB2].includes(row.brandId));
      expect(own).toEqual([
        { brandId: brandA, ownerId: a().id, cron: "0 9 * * *", runHour: 9, timezone: "Europe/Kyiv", dedupe: "supabase_gte" },
      ]);
    });
  });

  describe("run stats and the last run", () => {
    it("stores the run stats on the job", async () => {
      await setJobResult(service, jobA, stats);
      const { data } = await service.from("jobs").select("result").eq("id", jobA).single();
      expect(data?.result).toEqual(stats);
      await expect(setJobResult(service, UNKNOWN_ID, stats)).rejects.toBeInstanceOf(ScoutDbError);
    });

    it("reads the last run with topics found, cost and stats", async () => {
      const usage = await service.from("usage_events").insert([
        { job_id: jobA, owner_id: a().id, provider: "anthropic", model: "claude-haiku", cost_usd: 0.0012 },
        { job_id: jobA, owner_id: a().id, provider: "voyage", model: "voyage-3.5-lite", cost_usd: 0.00002 },
      ]);
      expect(usage.error).toBeNull();
      const done = await service.from("jobs").update({ status: "succeeded" }).eq("id", jobA);
      expect(done.error).toBeNull();

      const result = await getLastScoutRunFor(a().client, a().id, brandA);
      expect(result).toMatchObject({
        status: "ok",
        run: { jobId: jobA, status: "succeeded", topicsFound: 2, costUsd: 0.00122, stats, error: null },
      });
    });

    it("returns the newest scout job, null without one, and not_found for another owner's brand", async () => {
      const newer = await createJob(service, { ownerId: a().id, brandId: brandA, kind: "scout" });
      const running = await service.from("jobs").update({ status: "running", result: { strategy: "nope" } }).eq("id", newer.id);
      expect(running.error).toBeNull();
      expect(await getLastScoutRunFor(a().client, a().id, brandA)).toMatchObject({
        status: "ok",
        run: { jobId: newer.id, status: "running", topicsFound: 0, costUsd: 0, stats: null },
      });

      const empty = await createBrandAs(a().client, "Scout A3");
      expect(await getLastScoutRunFor(a().client, a().id, empty)).toEqual({ status: "ok", run: null });
      expect(await getLastScoutRunFor(b().client, b().id, brandA)).toEqual({ status: "not_found" });
    });
  });
});
