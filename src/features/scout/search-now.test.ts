import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FOCUS_MAX } from "@/features/scout/focus";
import type { ScoutRunStats } from "@/features/scout/run-stats";
import { ScoutRunError } from "@/features/scout/scout-run-error";
import {
  describeRunError,
  formatDedupeSummary,
  FOCUS_SHOWN_MAX,
  formatFocus,
  formatFound,
  formatLastRun,
  runToView,
  SEARCH_MESSAGES,
  searchErrorMessage,
  toLastRunState,
} from "@/features/scout/search-now-state";
import type { ScoutJobDeps } from "@/features/scout/run-scout-job";
import type { ScoutRunPayload } from "@/features/scout/start-scout-run";
import { createJob, setJobStatus } from "@/lib/db/jobs";
import type { LastScoutRun } from "@/lib/db/scout";
import { ensureOwner } from "@/lib/db/owner";
import { createLocalServiceClient, getLocalDbConfig, isLocalDbReachable } from "@/lib/db/test-utils/local-db";
import { createTestUser, deleteTestUsers } from "@/lib/db/test-utils/test-users";
import type { TestUser } from "@/lib/db/test-utils/test-users";
import { EmbeddingError } from "@/lib/embeddings/embedding-error";
import { getMemoryUsageSink, setUsageSink } from "@/lib/usage/record-usage";

// Search now (spec 004 slice 7): status / last-run formatting and error mapping without a DB, then
// the inline path of startScoutRunFor against the local Supabase stack (skipped when it isn't up).
// Fixture modes only: LLM, embeddings and sources never touch the network.

// `server-only` throws outside the react-server condition; Vitest runs plain Node.
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => null }));

const { startScoutRunFor } = await import("@/features/scout/start-scout-run");
const { scoutRunPayloadSchema } = await import("@/trigger/scout/scout-run");

const ENV_VARS = [
  "ANTHROPIC_API_KEY",
  "VOYAGE_API_KEY",
  "SCOUT_SOURCES",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
];

beforeEach(() => {
  for (const name of ENV_VARS) vi.stubEnv(name, "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

const stats = (overrides: Partial<ScoutRunStats> = {}): ScoutRunStats => ({
  strategy: "voyage",
  fetched: 38,
  afterBasic: 34,
  afterEmbedding: 31,
  scored: 31,
  saved: 4,
  failedSources: [],
  ms: { fetch: 10, dedupe: 5, score: 5, save: 5, total: 25 },
  ...overrides,
});

const run = (overrides: Partial<LastScoutRun> = {}): LastScoutRun => ({
  jobId: randomUUID(),
  status: "succeeded",
  createdAt: "2026-12-23T09:00:00.000Z",
  updatedAt: "2026-12-23T09:00:12.000Z",
  topicsFound: 4,
  costUsd: 0.0003,
  stats: stats(),
  error: null,
  ...overrides,
});

describe("last run line", () => {
  it("shows time in UTC, topics, cost and what the duplicate check dropped", () => {
    expect(formatLastRun(run())).toBe("Last run Dec 23, 09:00 UTC · 4 topics · $0.0003 · Voyage dropped 7 of 38");
  });

  it("uses one topic, adds failed sources and skips stats when there are none", () => {
    const failedSources = [
      { kind: "rss" as const, ref: "https://a.test/feed", reason: "timeout" },
      { kind: "subreddits" as const, ref: "Anxiety", reason: "http 403" },
    ];
    expect(formatLastRun(run({ topicsFound: 1, costUsd: 0, stats: stats({ failedSources }) }))).toBe(
      "Last run Dec 23, 09:00 UTC · 1 topic · $0.00 · Voyage dropped 7 of 38 · 2 sources failed",
    );
    expect(formatLastRun(run({ topicsFound: 0, stats: null }))).toBe("Last run Dec 23, 09:00 UTC · 0 topics · $0.0003");
  });

  it("covers no run, running, failed and cancelled", () => {
    expect(formatLastRun(null)).toBe("No searches yet.");
    expect(formatLastRun(run({ status: "running", stats: null }))).toBe("Search started Dec 23, 09:00 UTC, still running.");
    expect(formatLastRun(run({ status: "queued", stats: null }))).toBe("Search started Dec 23, 09:00 UTC, still running.");
    expect(formatLastRun(run({ status: "failed", error: "insufficient_coins" }))).toBe(
      "Last run failed Dec 23, 09:00 UTC: Not enough coins for a search.",
    );
    expect(formatLastRun(run({ status: "cancelled" }))).toBe("Last run cancelled Dec 23, 09:00 UTC.");
  });

  it("adds the run's focus, cut at a word when it's long", () => {
    expect(formatLastRun(run({ stats: stats({ focus: "sleep and screens" }) }))).toBe(
      'Last run Dec 23, 09:00 UTC · 4 topics · $0.0003 · Voyage dropped 7 of 38 · Focus: "sleep and screens"',
    );
    expect(formatFocus("sleep\n  and   screens")).toBe('Focus: "sleep and screens"');
    const long = formatFocus(`${"word ".repeat(40)}end`);
    expect(long.startsWith('Focus: "word word')).toBe(true);
    expect(long.endsWith('word…"')).toBe(true);
    expect(long.length).toBeLessThanOrEqual(FOCUS_SHOWN_MAX + 'Focus: ""'.length);
    const noSpaces = formatFocus("x".repeat(FOCUS_MAX));
    expect(noSpaces).toBe(`Focus: "${"x".repeat(FOCUS_SHOWN_MAX - 1)}…"`);
    expect(formatFocus("x".repeat(FOCUS_SHOWN_MAX))).toBe(`Focus: "${"x".repeat(FOCUS_SHOWN_MAX)}"`);
  });

  it("summarises each duplicate check against everything fetched", () => {
    expect(formatDedupeSummary(stats({ strategy: "basic", afterEmbedding: null }))).toBe("Basic dropped 4 of 38");
    expect(formatDedupeSummary(stats({ strategy: "supabase_gte" }))).toBe("gte-small dropped 7 of 38");
    expect(formatDedupeSummary(stats({ fetched: 0, afterBasic: 0, afterEmbedding: 0 }))).toBe("Voyage dropped 0 of 0");
  });

  it("reads stored job errors as short text", () => {
    expect(describeRunError(null)).toBe("The search failed.");
    expect(describeRunError("no sources")).toBe(SEARCH_MESSAGES.noSources);
    expect(describeRunError("brand not found")).toBe(SEARCH_MESSAGES.notFound);
    expect(describeRunError("supabase_gte embeddings http: 503 Service Unavailable")).toBe(SEARCH_MESSAGES.gteUnreachable);
    expect(describeRunError("getScoutBrand failed: boom")).toBe("getScoutBrand failed: boom");
    const long = describeRunError("x".repeat(500));
    expect(long).toHaveLength(120);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("search now states", () => {
  it("maps thrown errors to messages", () => {
    expect(searchErrorMessage(new ScoutRunError("insufficient_coins", "insufficient_coins"))).toBe("Not enough coins for a search.");
    expect(searchErrorMessage(new ScoutRunError("no_sources", "no sources"))).toBe(SEARCH_MESSAGES.noSources);
    expect(searchErrorMessage(new ScoutRunError("brand_not_found", "brand not found"))).toBe(SEARCH_MESSAGES.notFound);
    expect(searchErrorMessage(new ScoutRunError("job_mismatch", "x"))).toBe(SEARCH_MESSAGES.failed);
    expect(searchErrorMessage(new EmbeddingError("supabase_gte", "http", "503", 503))).toBe(SEARCH_MESSAGES.gteUnreachable);
    expect(searchErrorMessage(new EmbeddingError("supabase_gte", "network", "refused"))).toBe(SEARCH_MESSAGES.gteUnreachable);
    expect(searchErrorMessage(new EmbeddingError("supabase_gte", "timeout", "slow"))).toBe(SEARCH_MESSAGES.failed);
    expect(searchErrorMessage(new EmbeddingError("voyage", "http", "500", 500))).toBe(SEARCH_MESSAGES.failed);
    expect(searchErrorMessage(new Error("secret-ish detail"))).toBe("The search failed. Try again.");
  });

  it("turns a run into the status line", () => {
    expect(runToView(null)).toEqual({ status: "running" });
    expect(runToView(run({ status: "queued" }))).toEqual({ status: "running" });
    expect(runToView(run({ status: "running" }))).toEqual({ status: "running" });
    expect(runToView(run())).toEqual({ status: "found", count: 4 });
    expect(runToView(run({ topicsFound: 0 }))).toEqual({ status: "none" });
    expect(runToView(run({ status: "failed", error: "insufficient_coins" }))).toEqual({
      status: "error",
      message: SEARCH_MESSAGES.noCoins,
    });
    expect(runToView(run({ status: "cancelled" }))).toEqual({ status: "error", message: SEARCH_MESSAGES.cancelled });
    expect(formatFound(4)).toBe("Found 4 new topics.");
    expect(formatFound(1)).toBe("Found 1 new topic.");
  });

  it("reads the page's last-run result", () => {
    const last = run();
    expect(toLastRunState({ status: "ok", run: last })).toEqual({ status: "ok", run: last });
    expect(toLastRunState({ status: "not_found" })).toEqual({ status: "ok", run: null });
    expect(toLastRunState({ status: "not_configured" })).toEqual({ status: "ok", run: null });
    expect(toLastRunState({ status: "error", message: "nope" })).toEqual({ status: "error", message: "nope" });
  });
});

const config = getLocalDbConfig();
const reachable = await isLocalDbReachable(config);

describe.skipIf(!reachable)("startScoutRunFor on the local DB (fixture mode)", () => {
  const service = createLocalServiceClient(config);
  const clients = () => ({ user: owner().client, admin: service });
  let ownerUser: TestUser | undefined;
  let otherUser: TestUser | undefined;
  let calmisu = "";
  let freelancer = "";
  const owner = () => {
    if (!ownerUser) throw new Error("not seeded");
    return ownerUser;
  };

  const noNetwork = async (): Promise<Response> => {
    throw new Error("network is not allowed in tests");
  };
  const runDeps: ScoutJobDeps = { sourceFetch: noNetwork, embeddingFetch: noNetwork };

  const scoutJobs = async (brandId: string) => {
    const { data, error } = await service.from("jobs").select("id, status").eq("brand_id", brandId).eq("kind", "scout");
    if (error) throw new Error(error.message);
    return data;
  };

  beforeAll(async () => {
    ownerUser = await createTestUser(service, config, "search-now");
    otherUser = await createTestUser(service, config, "search-now-other");
    const seeded = await ensureOwner(service, owner().email);
    const [first, second] = seeded.brands.map((brand) => brand.id);
    if (!first || !second) throw new Error("seed brands missing");
    calmisu = first;
    freelancer = second;
    const { error } = await service.from("scout_schedules").update({ dedupe: "basic" }).in("brand_id", [calmisu, freelancer]);
    if (error) throw new Error(error.message);
  }, 60_000);

  afterAll(async () => {
    setUsageSink(getMemoryUsageSink());
    await deleteTestUsers(service, [ownerUser, otherUser]);
  }, 60_000);

  it("runs inline and returns the finished run with its topics; a second run finds none", async () => {
    const first = await startScoutRunFor(clients(), owner().id, calmisu, { run: runDeps });
    expect(first.status).toBe("finished");
    if (first.status !== "finished") return;
    expect(first.run).toMatchObject({ jobId: first.jobId, status: "succeeded" });
    expect(first.run.topicsFound).toBeGreaterThanOrEqual(3);
    expect(first.run.stats?.strategy).toBe("basic");
    expect(runToView(first.run)).toEqual({ status: "found", count: first.run.topicsFound });

    const second = await startScoutRunFor(clients(), owner().id, calmisu, { run: runDeps });
    expect(second).toMatchObject({ status: "finished", run: { status: "succeeded", topicsFound: 0 } });
  }, 30_000);

  it("refuses while a run is queued or running, unless it's stuck for 15 minutes", async () => {
    const jobId = randomUUID();
    await createJob(service, { id: jobId, ownerId: owner().id, brandId: freelancer, kind: "scout", estCoins: 5 });
    await setJobStatus(service, jobId, "running");
    const before = await scoutJobs(freelancer);

    expect(await startScoutRunFor(clients(), owner().id, freelancer, { run: runDeps })).toEqual({
      status: "error",
      message: SEARCH_MESSAGES.alreadyRunning,
    });
    expect(await scoutJobs(freelancer)).toHaveLength(before.length);

    // 16 minutes on, the job is stuck: it is marked failed ("stuck") and the new run goes ahead (the
    // DB allows one queued / running scout job per brand).
    const later = new Date(Date.now() + 16 * 60_000);
    const stuck = await startScoutRunFor(clients(), owner().id, freelancer, { run: runDeps, now: () => later });
    expect(stuck.status).toBe("finished");
    const row = await service.from("jobs").select("status, error").eq("id", jobId).single();
    expect(row.data).toEqual({ status: "failed", error: "stuck" });
  }, 30_000);

  it("reads a start refused by the one-active-run index as already running, on both paths", async () => {
    // An active job that isn't the newest one (as when another start raced ours): the "latest job"
    // check passes, so the unique index on jobs is what refuses the new job.
    const minuteAgo = new Date(Date.now() - 60_000).toISOString();
    const active = await service
      .from("jobs")
      .insert({ owner_id: owner().id, brand_id: calmisu, kind: "scout", status: "running", created_at: minuteAgo })
      .select("id")
      .single();
    if (active.error) throw new Error(active.error.message);
    const newer = await service
      .from("jobs")
      .insert({ owner_id: owner().id, brand_id: calmisu, kind: "scout", status: "succeeded" })
      .select("id")
      .single();
    if (newer.error) throw new Error(newer.error.message);
    const before = await scoutJobs(calmisu);

    const triggered: ScoutRunPayload[] = [];
    expect(
      await startScoutRunFor(clients(), owner().id, calmisu, { trigger: async (payload) => void triggered.push(payload) }),
    ).toEqual({ status: "error", message: SEARCH_MESSAGES.alreadyRunning });
    expect(await startScoutRunFor(clients(), owner().id, calmisu, { run: runDeps })).toEqual({
      status: "error",
      message: SEARCH_MESSAGES.alreadyRunning,
    });
    expect(triggered).toEqual([]);
    expect(await scoutJobs(calmisu)).toHaveLength(before.length);
    await setJobStatus(service, active.data.id, "failed", "test cleanup");
  }, 30_000);

  it("refuses another owner's brand without creating a job", async () => {
    if (!otherUser) throw new Error("not seeded");
    const before = await scoutJobs(calmisu);
    const result = await startScoutRunFor({ user: otherUser.client, admin: service }, otherUser.id, calmisu, { run: runDeps });
    expect(result).toEqual({ status: "error", message: SEARCH_MESSAGES.notFound });
    // Even with the owner's id, the other user's client can't see the brand (RLS).
    const spoofed = await startScoutRunFor({ user: otherUser.client, admin: service }, owner().id, calmisu, { run: runDeps });
    expect(spoofed).toEqual({ status: "error", message: SEARCH_MESSAGES.notFound });
    expect(await scoutJobs(calmisu)).toHaveLength(before.length);
  });

  it("refuses a brand without sources", async () => {
    const { error } = await service
      .from("scout_schedules")
      .update({ sources: { rss: [], subreddits: [], queries: [] } })
      .eq("brand_id", freelancer);
    if (error) throw new Error(error.message);
    expect(await startScoutRunFor(clients(), owner().id, freelancer, { run: runDeps })).toEqual({
      status: "error",
      message: SEARCH_MESSAGES.noSources,
    });
  });

  it("with Trigger.dev creates the queued job first and triggers scout-run with its id", async () => {
    const calls: ScoutRunPayload[] = [];
    const jobId = randomUUID();
    const result = await startScoutRunFor(clients(), owner().id, calmisu, {
      trigger: async (payload) => {
        const [job] = await scoutJobs(calmisu).then((jobs) => jobs.filter((row) => row.id === payload.jobId));
        expect(job?.status).toBe("queued");
        calls.push(payload);
      },
      newJobId: () => jobId,
    });
    expect(result).toEqual({ status: "started", jobId });
    expect(calls).toEqual([{ brandId: calmisu, jobId }]);

    // A second click while it's queued is refused.
    expect(await startScoutRunFor(clients(), owner().id, calmisu, { trigger: async () => undefined })).toEqual({
      status: "error",
      message: SEARCH_MESSAGES.alreadyRunning,
    });
  });

  // Focus (006). These run on the freelancer brand without saved sources.
  const clearSources = async (brandId: string) => {
    const { error } = await service.from("scout_schedules").update({ sources: { rss: [], subreddits: [], queries: [] } }).eq("brand_id", brandId);
    if (error) throw new Error(error.message);
  };

  it("refuses a focus over 300 characters with a readable message and creates no job", async () => {
    const before = await scoutJobs(freelancer);
    const triggered: ScoutRunPayload[] = [];
    const result = await startScoutRunFor(
      clients(),
      owner().id,
      freelancer,
      { run: runDeps, trigger: async (payload) => void triggered.push(payload) },
      { focus: "x".repeat(FOCUS_MAX + 1) },
    );
    expect(result).toEqual({ status: "error", message: SEARCH_MESSAGES.focusTooLong });
    expect(SEARCH_MESSAGES.focusTooLong).toBe("Keep the focus to 300 characters or fewer.");
    expect(triggered).toEqual([]);
    expect(await scoutJobs(freelancer)).toHaveLength(before.length);
  });

  it("treats a blank focus as none: a brand without sources is still refused", async () => {
    await clearSources(freelancer);
    expect(await startScoutRunFor(clients(), owner().id, freelancer, { run: runDeps }, { focus: "   " })).toEqual({
      status: "error",
      message: SEARCH_MESSAGES.noSources,
    });
  });

  it("runs a focus search inline for a brand without saved sources and stores the focus", async () => {
    await clearSources(freelancer);
    const result = await startScoutRunFor(clients(), owner().id, freelancer, { run: runDeps }, { focus: "  pricing freelance projects " });
    expect(result.status).toBe("finished");
    if (result.status !== "finished") return;
    expect(result.run).toMatchObject({ status: "succeeded" });
    expect(result.run.stats?.focus).toBe("pricing freelance projects");
    const row = await service.from("jobs").select("result").eq("id", result.jobId).single();
    expect(row.data?.result).toMatchObject({ focus: "pricing freelance projects" });
  }, 30_000);

  it("passes the trimmed focus in the scout-run payload, so retries reuse it", async () => {
    const calls: ScoutRunPayload[] = [];
    const jobId = randomUUID();
    const result = await startScoutRunFor(
      clients(),
      owner().id,
      freelancer,
      { trigger: async (payload) => void calls.push(payload), newJobId: () => jobId },
      { focus: " sleep and screens " },
    );
    expect(result).toEqual({ status: "started", jobId });
    expect(calls).toEqual([{ brandId: freelancer, jobId, focus: "sleep and screens" }]);
    expect(scoutRunPayloadSchema.parse(calls[0])).toEqual(calls[0]);
    await setJobStatus(service, jobId, "failed", "test cleanup");
  });
});

describe("scout-run payload", () => {
  it("accepts an optional focus, drops a blank one and rejects one over 300 characters", () => {
    const brandId = randomUUID();
    expect(scoutRunPayloadSchema.parse({ brandId })).toEqual({ brandId });
    expect(scoutRunPayloadSchema.parse({ brandId, focus: "  " }).focus).toBeUndefined();
    expect(scoutRunPayloadSchema.parse({ brandId, focus: " sleep " }).focus).toBe("sleep");
    expect(scoutRunPayloadSchema.safeParse({ brandId, focus: "x".repeat(FOCUS_MAX + 1) }).success).toBe(false);
  });
});
