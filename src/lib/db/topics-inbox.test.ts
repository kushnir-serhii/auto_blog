import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createJob, isActiveScoutConflict, setJobStatus } from "@/lib/db/jobs";
import { failStuckScoutJob } from "@/lib/db/scout-tasks";
import {
  createLocalAnonClient,
  createLocalServiceClient,
  getLocalDbConfig,
  isLocalDbReachable,
} from "@/lib/db/test-utils/local-db";
import type { LocalDbClient } from "@/lib/db/test-utils/local-db";
import { createTestUser, deleteTestUsers } from "@/lib/db/test-utils/test-users";
import type { TestUser } from "@/lib/db/test-utils/test-users";

// Topics inbox data layer and one scout run per brand (006 slice 1): list / counts / filter /
// pagination, status changes, `used` guarded by the DB trigger, owner isolation, the partial unique
// index on active scout jobs and stuck-job handling. DB suites run against the local Supabase stack
// and are skipped, not failed, when it isn't reachable.

// `server-only` throws outside the react-server condition; Vitest runs plain Node.
vi.mock("server-only", () => ({}));
// No Supabase env in tests: the cookie-bound wrappers report "not configured".
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => null }));

const {
  countInboxTopics,
  countInboxTopicsFor,
  INBOX_PAGE_SIZE,
  listInboxTopics,
  listInboxTopicsFor,
  setTopicStatus,
  setTopicStatusFor,
  TOPIC_MESSAGES,
} = await import("@/lib/db/topics-inbox");
type InboxStatus = Parameters<typeof setTopicStatusFor>[3];

const INSUFFICIENT_PRIVILEGE = "42501";
const SETUP_TIMEOUT_MS = 30_000;
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const BASE_TIME = Date.parse("2026-12-01T08:00:00Z");

describe("topics inbox without a database", () => {
  const offline = createLocalAnonClient(getLocalDbConfig());

  it("reports not_configured without Supabase env", async () => {
    expect(await listInboxTopics({ status: "new" })).toEqual({ status: "not_configured" });
    expect(await countInboxTopics()).toEqual({ status: "not_configured" });
    expect(await setTopicStatus(UNKNOWN_ID, "saved")).toEqual({ status: "not_configured" });
  });

  it("refuses malformed ids and statuses before touching the database", async () => {
    expect(await setTopicStatusFor(offline, UNKNOWN_ID, "not-a-uuid", "saved")).toEqual({ status: "not_found" });
    // A caller bypassing the types: `used` is never settable here.
    expect(await setTopicStatusFor(offline, UNKNOWN_ID, UNKNOWN_ID, "used" as InboxStatus)).toEqual({
      status: "error",
      message: TOPIC_MESSAGES.invalidStatus,
    });
    // Same for an unknown status filter.
    expect(await listInboxTopicsFor(offline, UNKNOWN_ID, { status: "archived" as "new" })).toEqual({
      status: "error",
      message: TOPIC_MESSAGES.invalidStatus,
    });
  });
});

const config = getLocalDbConfig();
const reachable = await isLocalDbReachable(config);

describe.skipIf(!reachable)("topics inbox on the local DB", () => {
  const service = createLocalServiceClient(config);

  let userA: TestUser | undefined;
  let userB: TestUser | undefined;
  const need = (user: TestUser | undefined, label: string): TestUser => {
    if (!user) throw new Error(`${label} not set up`);
    return user;
  };
  const a = () => need(userA, "user A");
  const b = () => need(userB, "user B");

  let brandA = "";
  let brandA2 = "";
  let brandB = "";
  // brandA: 25 new (newIds[0] newest), 2 saved, 1 skipped; brandA2: 1 new with bad sources, 1 used.
  let newIds: string[] = [];
  let a2NewTopic = "";
  let usedTopic = "";
  let otherOwnerTopic = "";

  const createBrandAs = async (client: LocalDbClient, name: string): Promise<string> => {
    const { data, error } = await client.rpc("create_brand", {
      p_name: name,
      p_niche_prompt: `niche ${name}`,
      p_voice_prompt: "",
      p_languages: ["en"],
    });
    if (error) throw new Error(`create_brand ${name}: ${error.message}`);
    return data;
  };

  type Seed = { title: string; status?: string; minutesAgo: number; sources?: unknown; score?: number | null };

  const insertTopics = async (brandId: string, seeds: Seed[]): Promise<string[]> => {
    const rows = seeds.map((seed) => ({
      brand_id: brandId,
      title: seed.title,
      angle: `Angle for ${seed.title}`,
      score: seed.score === undefined ? 0.75 : seed.score,
      status: seed.status ?? "new",
      sources: (seed.sources ?? [
        { title: `${seed.title} source`, url: "https://example.test/item", kind: "rss", ref: "https://example.test/feed.xml" },
      ]) as never, // Json column: test fixtures, including deliberately malformed ones.
      created_at: new Date(BASE_TIME - seed.minutesAgo * 60_000).toISOString(),
    }));
    const { data, error } = await service.from("topics").insert(rows).select("id");
    if (error) throw new Error(`topics: ${error.message}`);
    return data.map((row) => row.id);
  };

  const statusOf = async (topicId: string): Promise<string | undefined> => {
    const { data } = await service.from("topics").select("status").eq("id", topicId).single();
    return data?.status;
  };

  beforeAll(async () => {
    [userA, userB] = await Promise.all([createTestUser(service, config, "inbox-a"), createTestUser(service, config, "inbox-b")]);
    [brandA, brandA2, brandB] = await Promise.all([
      createBrandAs(a().client, "Inbox A"),
      createBrandAs(a().client, "Inbox A2"),
      createBrandAs(b().client, "Inbox B"),
    ]);

    newIds = await insertTopics(
      brandA,
      Array.from({ length: 25 }, (_, i) => ({ title: `New topic ${i}`, minutesAgo: i * 10 })),
    );
    await insertTopics(brandA, [
      { title: "Saved 1", status: "saved", minutesAgo: 5 },
      { title: "Saved 2", status: "saved", minutesAgo: 15 },
      { title: "Skipped 1", status: "skipped", minutesAgo: 25 },
    ]);
    [a2NewTopic = "", usedTopic = ""] = await insertTopics(brandA2, [
      {
        title: "A2 new with messy sources",
        minutesAgo: 1,
        score: null,
        sources: [
          { title: "Good", url: "https://example.test/good", kind: "subreddits", ref: "Anxiety" },
          { title: "No url", kind: "rss", ref: "x" },
          "not an object",
          { title: "Bad scheme", url: "javascript:alert(1)", kind: "rss", ref: "x" },
        ],
      },
      { title: "A2 used", status: "used", minutesAgo: 2 },
    ]);
    [otherOwnerTopic = ""] = await insertTopics(brandB, [{ title: "B topic", minutesAgo: 0 }]);
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await deleteTestUsers(service, [userA, userB]);
  }, SETUP_TIMEOUT_MS);

  describe("listInboxTopics", () => {
    it("lists 20 new topics per page, newest first, with brand name, angle, score, sources and total", async () => {
      const result = await listInboxTopicsFor(a().client, a().id, { status: "new", brandId: brandA, page: 1 });
      expect(result.status).toBe("ok");
      if (result.status !== "ok") return;
      expect(result).toMatchObject({ total: 25, page: 1, pageCount: 2, pageSize: INBOX_PAGE_SIZE });
      expect(result.topics.map((topic) => topic.id)).toEqual(newIds.slice(0, 20));
      expect(result.topics[0]).toEqual({
        id: newIds[0],
        brandId: brandA,
        brandName: "Inbox A",
        title: "New topic 0",
        angle: "Angle for New topic 0",
        score: 0.75,
        status: "new",
        sources: [
          { title: "New topic 0 source", url: "https://example.test/item", kind: "rss", ref: "https://example.test/feed.xml" },
        ],
        createdAt: expect.any(String),
      });

      const second = await listInboxTopicsFor(a().client, a().id, { status: "new", brandId: brandA, page: 2 });
      expect(second).toMatchObject({ status: "ok", total: 25, page: 2 });
      if (second.status === "ok") expect(second.topics.map((topic) => topic.id)).toEqual(newIds.slice(20));
    });

    it("clamps a page past the end to the last page and reads an invalid page as 1", async () => {
      const far = await listInboxTopicsFor(a().client, a().id, { status: "new", brandId: brandA, page: 99 });
      expect(far).toMatchObject({ status: "ok", page: 2, total: 25 });
      if (far.status === "ok") expect(far.topics).toHaveLength(5);

      for (const page of ["abc", 0, -3, 1.5, null, undefined]) {
        const result = await listInboxTopicsFor(a().client, a().id, { status: "new", brandId: brandA, page });
        expect(result).toMatchObject({ status: "ok", page: 1 });
      }
      expect(await listInboxTopicsFor(a().client, a().id, { status: "new", brandId: brandA, page: "2" })).toMatchObject({
        status: "ok",
        page: 2,
      });

      // No topics at all: page 1, empty, one page.
      const empty = await listInboxTopicsFor(a().client, a().id, { status: "skipped", brandId: brandA2, page: 3 });
      expect(empty).toEqual({ status: "ok", topics: [], total: 0, page: 1, pageCount: 1, pageSize: INBOX_PAGE_SIZE });
    });

    it("lists across all the owner's brands and filters by status and brand", async () => {
      const all = await listInboxTopicsFor(a().client, a().id, { status: "new" });
      expect(all).toMatchObject({ status: "ok", total: 26 });
      if (all.status === "ok") {
        expect(all.topics[0]?.id).toBe(newIds[0]);
        expect(all.topics.some((topic) => topic.id === otherOwnerTopic)).toBe(false);
      }

      const saved = await listInboxTopicsFor(a().client, a().id, { status: "saved" });
      expect(saved.status === "ok" && saved.topics.map((topic) => topic.title)).toEqual(["Saved 1", "Saved 2"]);

      const a2 = await listInboxTopicsFor(a().client, a().id, { status: "new", brandId: brandA2 });
      expect(a2).toMatchObject({ status: "ok", total: 1 });
      if (a2.status === "ok") {
        // Lenient sources: only the well-formed entry is kept; a missing score reads as null.
        expect(a2.topics[0]).toMatchObject({
          id: a2NewTopic,
          brandName: "Inbox A2",
          score: null,
          sources: [{ title: "Good", url: "https://example.test/good", kind: "subreddits", ref: "Anxiety" }],
        });
      }

      const used = await listInboxTopicsFor(a().client, a().id, { status: "used" });
      expect(used.status === "ok" && used.topics.map((topic) => topic.id)).toEqual([usedTopic]);
    });

    it("doesn't show another owner's topics or brand", async () => {
      expect(await listInboxTopicsFor(b().client, b().id, { status: "new", brandId: brandA })).toEqual({ status: "not_found" });
      expect(await listInboxTopicsFor(a().client, a().id, { status: "new", brandId: "nope" })).toEqual({ status: "not_found" });
      // B's client with A's id: RLS still hides A's rows.
      const spoofed = await listInboxTopicsFor(b().client, a().id, { status: "new" });
      expect(spoofed).toMatchObject({ status: "ok", total: 0, topics: [] });
      const own = await listInboxTopicsFor(b().client, b().id, { status: "new" });
      expect(own.status === "ok" && own.topics.map((topic) => topic.id)).toEqual([otherOwnerTopic]);
    });
  });

  describe("countInboxTopics", () => {
    it("counts per status for all brands and for one brand", async () => {
      expect(await countInboxTopicsFor(a().client, a().id)).toEqual({
        status: "ok",
        counts: { new: 26, saved: 2, skipped: 1, used: 1 },
      });
      expect(await countInboxTopicsFor(a().client, a().id, { brandId: brandA2 })).toEqual({
        status: "ok",
        counts: { new: 1, saved: 0, skipped: 0, used: 1 },
      });
      expect(await countInboxTopicsFor(b().client, b().id, { brandId: brandA })).toEqual({ status: "not_found" });
      expect(await countInboxTopicsFor(b().client, a().id)).toEqual({
        status: "ok",
        counts: { new: 0, saved: 0, skipped: 0, used: 0 },
      });
    });
  });

  describe("setTopicStatus", () => {
    it("moves a topic new → saved → skipped → new and returns the updated topic", async () => {
      const id = newIds[24] ?? "";
      for (const status of ["saved", "skipped", "new"] as const) {
        const result = await setTopicStatusFor(a().client, a().id, id, status);
        expect(result).toMatchObject({ status: "ok", topic: { id, status, brandName: "Inbox A", title: "New topic 24" } });
        expect(await statusOf(id)).toBe(status);
      }
      // Setting the current status again is a no-op that still returns the topic.
      expect(await setTopicStatusFor(a().client, a().id, id, "new")).toMatchObject({ status: "ok", topic: { status: "new" } });
    });

    it("refuses a used topic with a readable message and leaves it used", async () => {
      expect(await setTopicStatusFor(a().client, a().id, usedTopic, "saved")).toEqual({
        status: "error",
        message: TOPIC_MESSAGES.used,
      });
      expect(await statusOf(usedTopic)).toBe("used");
    });

    it("doesn't let another owner change a topic", async () => {
      const id = newIds[23] ?? "";
      expect(await setTopicStatusFor(b().client, b().id, id, "skipped")).toEqual({ status: "not_found" });
      expect(await setTopicStatusFor(b().client, a().id, id, "skipped")).toEqual({ status: "not_found" });
      // Directly through the API too: RLS matches no row.
      const direct = await b().client.from("topics").update({ status: "skipped" }).eq("id", id).select("id");
      expect(direct.error).toBeNull();
      expect(direct.data).toEqual([]);
      expect(await statusOf(id)).toBe("new");
      expect(await setTopicStatusFor(a().client, a().id, UNKNOWN_ID, "saved")).toEqual({ status: "not_found" });
    });
  });

  describe("topics_guard_used_status trigger", () => {
    // EXECUTE on the trigger function is revoked from authenticated; triggers fire regardless (the
    // privilege is checked when the trigger is created, not when it fires). These prove it.
    it("blocks a signed-in owner from moving a topic to or from used, or inserting one", async () => {
      const toUsed = await a().client.from("topics").update({ status: "used" }).eq("id", a2NewTopic).select("id");
      expect(toUsed.error).toMatchObject({ code: INSUFFICIENT_PRIVILEGE, message: "topic_status_used" });
      expect(await statusOf(a2NewTopic)).toBe("new");

      const fromUsed = await a().client.from("topics").update({ status: "new" }).eq("id", usedTopic).select("id");
      expect(fromUsed.error).toMatchObject({ code: INSUFFICIENT_PRIVILEGE, message: "topic_status_used" });
      expect(await statusOf(usedTopic)).toBe("used");

      const inserted = await a().client.from("topics").insert({ brand_id: brandA2, title: "Sneaky", status: "used" });
      expect(inserted.error).toMatchObject({ code: INSUFFICIENT_PRIVILEGE, message: "topic_status_used" });

      // Other columns of a used topic stay editable by its owner (title untouched by the guard).
      const retitled = await a().client.from("topics").update({ title: "A2 used" }).eq("id", usedTopic).select("id");
      expect(retitled.error).toBeNull();
      expect(retitled.data).toHaveLength(1);
    });

    it("lets the service role (writers) set and clear used", async () => {
      const set = await service.from("topics").update({ status: "used" }).eq("id", a2NewTopic);
      expect(set.error).toBeNull();
      expect(await statusOf(a2NewTopic)).toBe("used");
      const cleared = await service.from("topics").update({ status: "new" }).eq("id", a2NewTopic);
      expect(cleared.error).toBeNull();
      expect(await statusOf(a2NewTopic)).toBe("new");
    });
  });

  describe("one active scout job per brand", () => {
    it("fails a second queued scout job for a brand; other brands, kinds and finished jobs don't count", async () => {
      const first = await createJob(service, { ownerId: a().id, brandId: brandA, kind: "scout" });
      const second = await createJob(service, { ownerId: a().id, brandId: brandA, kind: "scout" }).then(
        () => null,
        (error: unknown) => error,
      );
      expect(isActiveScoutConflict(second)).toBe(true);

      // A fixed-id (idempotent) create is refused the same way.
      const fixed = await createJob(service, { id: UNKNOWN_ID, ownerId: a().id, brandId: brandA, kind: "scout" }).then(
        () => null,
        (error: unknown) => error,
      );
      expect(isActiveScoutConflict(fixed)).toBe(true);

      // Another brand and another kind are fine; running counts as active too.
      const other = await createJob(service, { ownerId: a().id, brandId: brandA2, kind: "scout" });
      const write = await createJob(service, { ownerId: a().id, brandId: brandA, kind: "write" });
      await setJobStatus(service, first.id, "running");
      await expect(createJob(service, { ownerId: a().id, brandId: brandA, kind: "scout" })).rejects.toSatisfy(isActiveScoutConflict);

      // Once the first one finishes, a new one can start.
      await setJobStatus(service, first.id, "succeeded");
      const next = await createJob(service, { ownerId: a().id, brandId: brandA, kind: "scout" });
      expect(next.status).toBe("queued");

      await Promise.all([next, other, write].map((job) => setJobStatus(service, job.id, "succeeded")));
    });

    it("replaces a stuck job: failStuckScoutJob fails it only while it is still stale and active", async () => {
      const staleAt = new Date(Date.now() - 20 * 60_000).toISOString();
      const staleBefore = new Date(Date.now() - 15 * 60_000).toISOString();
      const stuck = await service
        .from("jobs")
        .insert({ owner_id: a().id, brand_id: brandA, kind: "scout", status: "running", updated_at: staleAt })
        .select("id")
        .single();
      if (stuck.error) throw new Error(stuck.error.message);

      expect(await failStuckScoutJob(service, stuck.data.id, staleBefore)).toBe(true);
      const row = await service.from("jobs").select("status, error").eq("id", stuck.data.id).single();
      expect(row.data).toEqual({ status: "failed", error: "stuck" });
      // The slot is free again.
      const fresh = await createJob(service, { ownerId: a().id, brandId: brandA, kind: "scout" });

      // A job that changed recently (alive) or already finished is left alone.
      expect(await failStuckScoutJob(service, fresh.id, staleBefore)).toBe(false);
      expect(await failStuckScoutJob(service, stuck.data.id, new Date().toISOString())).toBe(false);
      const freshRow = await service.from("jobs").select("status").eq("id", fresh.id).single();
      expect(freshRow.data?.status).toBe("queued");
      await setJobStatus(service, fresh.id, "succeeded");
    });

    it("doesn't let a signed-in owner write jobs at all", async () => {
      const inserted = await a().client.from("jobs").insert({ owner_id: a().id, brand_id: brandA, kind: "scout" });
      expect(inserted.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
    });
  });
});
