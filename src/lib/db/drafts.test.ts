import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { DraftContent } from "@/features/blog/draft-schema";
import {
  createDraft,
  failDraft,
  finishDraft,
  getTaskDraft,
  markDraftPublished,
  markTopicUsed,
  releaseTopic,
  setDraftPublishError,
} from "@/lib/db/drafts-tasks";
import {
  createLocalAnonClient,
  createLocalServiceClient,
  getLocalDbConfig,
  isLocalDbReachable,
} from "@/lib/db/test-utils/local-db";
import type { LocalDbClient } from "@/lib/db/test-utils/local-db";
import { createTestUser, deleteTestUsers } from "@/lib/db/test-utils/test-users";
import type { TestUser } from "@/lib/db/test-utils/test-users";

// Drafts data layer (007 slice 1): app side (`@/lib/db/drafts`, cookie client, RLS) and task side
// (`@/lib/db/drafts-tasks`, service role). Covers owner isolation, the allowed / refused status moves
// (drafts_guard_owner_changes trigger + reject_draft()), the one-live-blog-draft-per-topic index and
// the topic used / saved round trip. DB suites run against the local Supabase stack and are skipped,
// not failed, when it isn't reachable.

// `server-only` throws outside the react-server condition; Vitest runs plain Node.
vi.mock("server-only", () => ({}));
// No Supabase env in tests: the cookie-bound wrappers report "not configured".
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: async () => null }));

const {
  countDrafts,
  countDraftsFor,
  DRAFT_MESSAGES,
  DRAFTS_PAGE_SIZE,
  getDraft,
  getDraftFor,
  listDrafts,
  listDraftsFor,
  listLiveDraftsForTopics,
  listLiveDraftsForTopicsFor,
  setDraftStatus,
  setDraftStatusFor,
  updateDraftContent,
  updateDraftContentFor,
} = await import("@/lib/db/drafts");
type OwnerDraftStatus = Parameters<typeof setDraftStatusFor>[3];

const INSUFFICIENT_PRIVILEGE = "42501";
const UNIQUE_VIOLATION = "23505";
const NO_DATA_FOUND = "P0002";
const SETUP_TIMEOUT_MS = 30_000;
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

const article = (title: string): DraftContent => ({
  title,
  description: `How ${title.toLowerCase()} helps on a busy day.`,
  slug: title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
  tags: ["anxiety", "calm"],
  faq: [{ question: "Is this medical advice?", answer: "No. Talk to a professional for clinical questions." }],
  quizCta: "anxiety",
  body: "## Why it helps\n\nShort, practical steps.\n\n## Try it\n\n1. Breathe in.\n2. Breathe out.",
  intent: "explainer",
  wordCount: 1300,
});

describe("drafts data access without a database", () => {
  const offline = createLocalAnonClient(getLocalDbConfig());

  it("reports not_configured without Supabase env", async () => {
    expect(await listDrafts({ status: "pending_review" })).toEqual({ status: "not_configured" });
    expect(await countDrafts()).toEqual({ status: "not_configured" });
    expect(await getDraft(UNKNOWN_ID)).toEqual({ status: "not_configured" });
    expect(await updateDraftContent(UNKNOWN_ID, article("Calm"))).toEqual({ status: "not_configured" });
    expect(await setDraftStatus(UNKNOWN_ID, "approved")).toEqual({ status: "not_configured" });
    expect(await listLiveDraftsForTopics([UNKNOWN_ID])).toEqual({ status: "not_configured" });
  });

  it("refuses malformed ids, statuses and content before touching the database", async () => {
    expect(await getDraftFor(offline, UNKNOWN_ID, "not-a-uuid")).toEqual({ status: "not_found" });
    expect(await listLiveDraftsForTopicsFor(offline, UNKNOWN_ID, ["not-a-uuid"])).toEqual({ status: "ok", drafts: {} });
    expect(await setDraftStatusFor(offline, UNKNOWN_ID, "not-a-uuid", "approved")).toEqual({ status: "not_found" });
    // A caller bypassing the types: published / generating are never settable by an owner.
    expect(await setDraftStatusFor(offline, UNKNOWN_ID, UNKNOWN_ID, "published" as OwnerDraftStatus)).toEqual({
      status: "error",
      message: DRAFT_MESSAGES.invalidStatus,
    });

    const invalid = await updateDraftContentFor(offline, UNKNOWN_ID, UNKNOWN_ID, {
      ...article("Calm"),
      slug: "Not A Slug",
      body: "# Title\n\nText",
    });
    expect(invalid).toMatchObject({
      status: "error",
      issues: [
        { path: "slug", message: "Use lowercase letters, numbers and single hyphens (e.g. calm-breathing-at-night)." },
        { path: "body", message: "Remove the H1 (# …) from the body: the title is the page's H1." },
      ],
    });
  });
});

const config = getLocalDbConfig();
const reachable = await isLocalDbReachable(config);

describe.skipIf(!reachable)("drafts on the local DB", () => {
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

  const insertTopic = async (brandId: string, title: string, status = "saved"): Promise<string> => {
    const { data, error } = await service.from("topics").insert({ brand_id: brandId, title, status }).select("id").single();
    if (error) throw new Error(`topic ${title}: ${error.message}`);
    return data.id;
  };

  const topicStatus = async (topicId: string): Promise<string | undefined> => {
    const { data } = await service.from("topics").select("status").eq("id", topicId).single();
    return data?.status;
  };

  const draftStatus = async (draftId: string): Promise<string | undefined> => {
    const { data } = await service.from("drafts").select("status").eq("id", draftId).single();
    return data?.status;
  };

  // A pending_review draft for a fresh topic.
  const readyDraft = async (brandId: string, title: string, status = "saved"): Promise<{ topicId: string; draftId: string }> => {
    const topicId = await insertTopic(brandId, title, status);
    const created = await createDraft(service, { topicId });
    if (created.status !== "created") throw new Error(`createDraft ${title}: ${created.status}`);
    await finishDraft(service, created.draft.id, article(title));
    return { topicId, draftId: created.draft.id };
  };

  beforeAll(async () => {
    [userA, userB] = await Promise.all([createTestUser(service, config, "drafts-a"), createTestUser(service, config, "drafts-b")]);
    [brandA, brandA2, brandB] = await Promise.all([
      createBrandAs(a().client, "Drafts A"),
      createBrandAs(a().client, "Drafts A2"),
      createBrandAs(b().client, "Drafts B"),
    ]);
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await deleteTestUsers(service, [userA, userB]);
  }, SETUP_TIMEOUT_MS);

  describe("task side", () => {
    it("creates a generating draft owned by the brand's owner and refuses a second live one", async () => {
      const topicId = await insertTopic(brandA, "Create once");
      const created = await createDraft(service, { topicId });
      expect(created.status).toBe("created");
      if (created.status !== "created") return;
      expect(created.draft).toMatchObject({
        ownerId: a().id,
        brandId: brandA,
        topicId,
        channel: "blog",
        status: "generating",
        topicStatusBefore: "saved",
        jobId: null,
      });
      // Generating doesn't take the topic yet.
      expect(await topicStatus(topicId)).toBe("saved");

      expect(await createDraft(service, { topicId })).toEqual({ status: "live_draft_exists", draftId: created.draft.id });

      // The index itself, without the helper.
      const direct = await service
        .from("drafts")
        .insert({ owner_id: a().id, brand_id: brandA, topic_id: topicId, channel: "blog", content: {} })
        .select("id");
      expect(direct.error?.code).toBe(UNIQUE_VIOLATION);
    });

    it("keeps owner_id equal to the brand's owner", async () => {
      const topicId = await insertTopic(brandA, "Wrong owner");
      const { error } = await service
        .from("drafts")
        .insert({ owner_id: b().id, brand_id: brandA, topic_id: topicId, channel: "blog", content: {} });
      expect(error?.code).toBe("23503");
    });

    it("finishes a draft (pending_review, content, topic used) and is idempotent", async () => {
      const topicId = await insertTopic(brandA, "Finish me");
      const created = await createDraft(service, { topicId });
      if (created.status !== "created") throw new Error("not created");

      const finished = await finishDraft(service, created.draft.id, article("Finish me"));
      expect(finished.status).toBe("pending_review");
      expect(finished.content).toMatchObject({ title: "Finish me", slug: "finish-me", intent: "explainer", wordCount: 1300 });
      expect(await topicStatus(topicId)).toBe("used");

      const again = await finishDraft(service, created.draft.id, article("Finish me"));
      expect(again.status).toBe("pending_review");

      // Invalid content never reaches the row.
      await expect(finishDraft(service, created.draft.id, { ...article("x"), tags: [] })).rejects.toThrow();
    });

    it("fails a draft and puts the topic back to its status before the draft", async () => {
      // Failed while generating: the topic was never used and stays as it was.
      const freshTopic = await insertTopic(brandA, "Fails early", "new");
      const early = await createDraft(service, { topicId: freshTopic });
      if (early.status !== "created") throw new Error("not created");
      const failed = await failDraft(service, early.draft.id, "The writer returned invalid JSON twice.");
      expect(failed).toMatchObject({ status: "failed", error: "The writer returned invalid JSON twice." });
      expect(await topicStatus(freshTopic)).toBe("new");
      // A failed draft isn't live: the topic can get a new one.
      const retry = await createDraft(service, { topicId: freshTopic });
      expect(retry.status).toBe("created");

      // Failed after the topic became used (a regenerate run): back to `new`, its status before.
      const { topicId, draftId } = await readyDraft(brandA, "Fails on regenerate", "new");
      expect(await topicStatus(topicId)).toBe("used");
      await service.from("drafts").update({ status: "generating" }).eq("id", draftId);
      await failDraft(service, draftId, "Timed out.");
      expect(await topicStatus(topicId)).toBe("new");
      expect(await failDraft(service, draftId, "Timed out.")).toMatchObject({ status: "failed" });
    });

    it("marks topics used and releases them only when no other draft needs them", async () => {
      const topicId = await insertTopic(brandA, "Shared topic");
      await markTopicUsed(service, topicId);
      expect(await topicStatus(topicId)).toBe("used");
      expect(await releaseTopic(service, topicId)).toBe(true);
      expect(await topicStatus(topicId)).toBe("saved");

      const { topicId: busy, draftId } = await readyDraft(brandA, "Busy topic");
      expect(await releaseTopic(service, busy)).toBe(false);
      expect(await topicStatus(busy)).toBe("used");
      expect(await releaseTopic(service, busy, { exceptDraftId: draftId, status: "skipped" })).toBe(true);
      expect(await topicStatus(busy)).toBe("skipped");
    });

    it("publishes only an approved draft, records the sha and time, and is idempotent", async () => {
      const { draftId } = await readyDraft(brandA, "Publish me");
      const published = { ref: "fixture-sha-1234", at: "2026-12-23T10:00:00.000Z" };
      await expect(markDraftPublished(service, draftId, published)).rejects.toThrow(/expected approved/);

      expect((await setDraftStatusFor(a().client, a().id, draftId, "approved")).status).toBe("ok");
      await setDraftPublishError(service, draftId, "GitHub said 409.");
      expect((await getTaskDraft(service, draftId))?.error).toBe("GitHub said 409.");

      const done = await markDraftPublished(service, draftId, published);
      expect(done).toMatchObject({ status: "published", publishedRef: "fixture-sha-1234", error: null });
      expect(Date.parse(done.publishedAt ?? "")).toBe(Date.parse(published.at));
      expect((await markDraftPublished(service, draftId, published)).status).toBe("published");
      await expect(markDraftPublished(service, draftId, { ...published, ref: "other" })).rejects.toThrow();

      // An owner can't move a published draft back.
      expect(await setDraftStatusFor(a().client, a().id, draftId, "pending_review")).toEqual({
        status: "error",
        message: DRAFT_MESSAGES.unapprove,
      });
    });
  });

  describe("owner moves", () => {
    it("approves, refuses edits while approved, unapproves and edits again", async () => {
      const { draftId } = await readyDraft(brandA, "Review me");

      const approved = await setDraftStatusFor(a().client, a().id, draftId, "approved");
      expect(approved).toMatchObject({ status: "ok", draft: { status: "approved", title: "Review me" } });
      expect(await setDraftStatusFor(a().client, a().id, draftId, "approved")).toEqual({
        status: "error",
        message: DRAFT_MESSAGES.same,
      });
      expect(await updateDraftContentFor(a().client, a().id, draftId, article("Changed"))).toEqual({
        status: "error",
        message: DRAFT_MESSAGES.edit,
      });
      expect(await setDraftStatusFor(a().client, a().id, draftId, "rejected")).toEqual({
        status: "error",
        message: DRAFT_MESSAGES.reject,
      });

      expect(await setDraftStatusFor(a().client, a().id, draftId, "pending_review")).toMatchObject({
        status: "ok",
        draft: { status: "pending_review" },
      });
      const edited = await updateDraftContentFor(a().client, a().id, draftId, { ...article("Edited title"), tags: [" calm "] });
      expect(edited).toMatchObject({ status: "ok", draft: { title: "Edited title", content: { tags: ["calm"] } } });
      const reloaded = await getDraftFor(a().client, a().id, draftId);
      expect(reloaded).toMatchObject({ status: "ok", draft: { title: "Edited title", brandName: "Drafts A", topicTitle: "Review me" } });
    });

    it("refuses moves and edits outside the allowed ones, in the helper and in the DB", async () => {
      const topicId = await insertTopic(brandA, "Still generating");
      const created = await createDraft(service, { topicId });
      if (created.status !== "created") throw new Error("not created");
      const id = created.draft.id;

      expect(await setDraftStatusFor(a().client, a().id, id, "approved")).toEqual({
        status: "error",
        message: DRAFT_MESSAGES.approve,
      });
      expect(await updateDraftContentFor(a().client, a().id, id, article("Too early"))).toEqual({
        status: "error",
        message: DRAFT_MESSAGES.edit,
      });

      // Straight to the table with the owner's session.
      for (const status of ["approved", "published", "failed", "rejected", "pending_review"] as const) {
        const moved = await a().client.from("drafts").update({ status }).eq("id", id).select("id");
        expect(moved.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
        expect(moved.error?.message).toContain("draft_status_move");
      }
      const content = await a().client.from("drafts").update({ content: { title: "x" } }).eq("id", id).select("id");
      expect(content.error?.message).toContain("draft_content_locked");
      // Only status and content are updatable at all.
      const ref = await a().client.from("drafts").update({ published_ref: "fake" }).eq("id", id).select("id");
      expect(ref.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
      expect(await draftStatus(id)).toBe("generating");

      // pending_review → rejected straight to the table is refused too: reject goes through reject_draft().
      const { draftId } = await readyDraft(brandA, "Reject only via function");
      const direct = await a().client.from("drafts").update({ status: "rejected" }).eq("id", draftId).select("id");
      expect(direct.error?.message).toContain("draft_status_move");
    });

    it("rejects a draft and puts its topic back to saved, then allows a new draft", async () => {
      const { topicId, draftId } = await readyDraft(brandA, "Reject me", "new");
      expect(await topicStatus(topicId)).toBe("used");

      expect(await setDraftStatusFor(a().client, a().id, draftId, "rejected")).toMatchObject({
        status: "ok",
        draft: { status: "rejected" },
      });
      expect(await topicStatus(topicId)).toBe("saved");
      expect(await setDraftStatusFor(a().client, a().id, draftId, "rejected")).toEqual({
        status: "error",
        message: DRAFT_MESSAGES.same,
      });
      expect(await setDraftStatusFor(a().client, a().id, draftId, "approved")).toEqual({
        status: "error",
        message: DRAFT_MESSAGES.approve,
      });

      const next = await createDraft(service, { topicId });
      expect(next.status).toBe("created");
    });
  });

  describe("owner isolation", () => {
    it("hides A's drafts from B and refuses B's changes", async () => {
      const { draftId } = await readyDraft(brandA, "Private draft");

      expect(await getDraftFor(b().client, b().id, draftId)).toEqual({ status: "not_found" });
      // Even with A's id as the filter, B's session sees nothing (RLS).
      expect(await getDraftFor(b().client, a().id, draftId)).toEqual({ status: "not_found" });
      const read = await b().client.from("drafts").select("id").eq("id", draftId);
      expect(read.data).toEqual([]);

      expect(await setDraftStatusFor(b().client, b().id, draftId, "approved")).toEqual({ status: "not_found" });
      expect(await updateDraftContentFor(b().client, b().id, draftId, article("Hijack"))).toEqual({ status: "not_found" });
      const update = await b().client.from("drafts").update({ status: "approved" }).eq("id", draftId).select("id");
      expect(update.data).toEqual([]);
      const reject = await b().client.rpc("reject_draft", { p_draft: draftId });
      expect(reject.error?.code).toBe(NO_DATA_FOUND);
      const anon = await createLocalAnonClient(config).rpc("reject_draft", { p_draft: draftId });
      expect(anon.error?.code).toBe(INSUFFICIENT_PRIVILEGE);

      expect(await draftStatus(draftId)).toBe("pending_review");
      expect(await listDraftsFor(b().client, b().id, { status: "pending_review", brandId: brandA })).toEqual({
        status: "not_found",
      });
    });
  });

  describe("live drafts for topics", () => {
    it("maps a page of topics to their live blog draft in one read, owner only", async () => {
      const generatingTopic = await insertTopic(brandA, "Live generating", "new");
      const generating = await createDraft(service, { topicId: generatingTopic });
      if (generating.status !== "created") throw new Error("not created");
      const { topicId: readyTopic, draftId: readyId } = await readyDraft(brandA, "Live ready", "new");
      const failedTopic = await insertTopic(brandA, "Live failed");
      const failing = await createDraft(service, { topicId: failedTopic });
      if (failing.status === "created") await failDraft(service, failing.draft.id, "Writer timed out.");
      const plainTopic = await insertTopic(brandA, "No draft");

      const ids = [generatingTopic, readyTopic, failedTopic, plainTopic, "not-a-uuid"];
      expect(await listLiveDraftsForTopicsFor(a().client, a().id, ids)).toEqual({
        status: "ok",
        drafts: {
          [generatingTopic]: { draftId: generating.draft.id, status: "generating" },
          [readyTopic]: { draftId: readyId, status: "pending_review" },
        },
      });
      expect(await listLiveDraftsForTopicsFor(b().client, b().id, ids)).toEqual({ status: "ok", drafts: {} });
      expect(await listLiveDraftsForTopicsFor(a().client, a().id, [])).toEqual({ status: "ok", drafts: {} });
    });
  });

  describe("queue", () => {
    let draftsA2: string[] = [];

    beforeAll(async () => {
      // brandA2: 22 pending_review, 1 generating, 1 failed. brandB: 1 pending_review.
      const ready = [];
      for (let i = 0; i < DRAFTS_PAGE_SIZE + 2; i += 1) ready.push(await readyDraft(brandA2, `Queue ${i}`));
      draftsA2 = ready.map((item) => item.draftId);
      const generating = await createDraft(service, { topicId: await insertTopic(brandA2, "Queue generating") });
      const failing = await createDraft(service, { topicId: await insertTopic(brandA2, "Queue failed") });
      if (failing.status === "created") await failDraft(service, failing.draft.id, "Writer timed out.");
      if (generating.status !== "created") throw new Error("not created");
      await readyDraft(brandB, "B's draft");
    }, 120_000);

    it("counts drafts per status for one brand", async () => {
      expect(await countDraftsFor(a().client, a().id, { brandId: brandA2 })).toEqual({
        status: "ok",
        counts: { generating: 1, pending_review: DRAFTS_PAGE_SIZE + 2, approved: 0, rejected: 0, published: 0, failed: 1 },
      });
      expect(await countDraftsFor(a().client, a().id, { brandId: brandB })).toEqual({ status: "not_found" });
    });

    it("lists one or several statuses, newest first, with pages and clamping", async () => {
      const first = await listDraftsFor(a().client, a().id, { status: "pending_review", brandId: brandA2 });
      expect(first.status).toBe("ok");
      if (first.status !== "ok") return;
      expect(first).toMatchObject({ total: DRAFTS_PAGE_SIZE + 2, page: 1, pageCount: 2, pageSize: DRAFTS_PAGE_SIZE });
      expect(first.drafts).toHaveLength(DRAFTS_PAGE_SIZE);
      expect(first.drafts[0]).toMatchObject({
        id: draftsA2[draftsA2.length - 1],
        brandName: "Drafts A2",
        topicTitle: `Queue ${DRAFTS_PAGE_SIZE + 1}`,
        title: `Queue ${DRAFTS_PAGE_SIZE + 1}`,
        wordCount: 1300,
        intent: "explainer",
        channel: "blog",
      });

      const clamped = await listDraftsFor(a().client, a().id, { status: "pending_review", brandId: brandA2, page: 99 });
      expect(clamped).toMatchObject({ status: "ok", page: 2 });
      if (clamped.status === "ok") expect(clamped.drafts).toHaveLength(2);

      const review = await listDraftsFor(a().client, a().id, {
        status: ["generating", "failed"],
        brandId: brandA2,
      });
      expect(review.status).toBe("ok");
      if (review.status !== "ok") return;
      expect(review.drafts.map((draft) => [draft.status, draft.title, draft.error])).toEqual([
        ["failed", "", "Writer timed out."],
        ["generating", "", null],
      ]);

      // Across all of A's brands: B's draft never shows.
      const all = await listDraftsFor(a().client, a().id, { status: "pending_review", page: "junk" });
      expect(all.status === "ok" ? all.drafts.every((draft) => draft.brandId !== brandB) : false).toBe(true);
    });
  });
});
