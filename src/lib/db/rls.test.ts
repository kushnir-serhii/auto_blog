import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  assertLocalUrl,
  createLocalAnonClient,
  createLocalServiceClient,
  getLocalDbConfig,
  isLocalDbReachable,
} from "@/lib/db/test-utils/local-db";
import type { LocalDbClient } from "@/lib/db/test-utils/local-db";
import { createTestUser, deleteTestUsers } from "@/lib/db/test-utils/test-users";
import type { TestUser } from "@/lib/db/test-utils/test-users";

// RLS suite for the core schema. Runs against the local Supabase stack (`pnpm db:start`);
// skipped, not failed, when it isn't reachable.

const PUBLIC_TABLES = [
  "brand_modules",
  "brands",
  "coin_ledger",
  "drafts",
  "jobs",
  "profiles",
  "scout_schedules",
  "telegram_links",
  "topic_embeddings",
  "topics",
  "usage_events",
] as const;

const CONTENT_TABLES = ["brands", "topics", "drafts"] as const;

// Postgres "insufficient_privilege": raised for missing grants and RLS WITH CHECK violations.
const INSUFFICIENT_PRIVILEGE = "42501";
// Postgres "foreign_key_violation".
const FOREIGN_KEY_VIOLATION = "23503";

const SETUP_TIMEOUT_MS = 30_000;

type BrandContent = { brandId: string; topicId: string; draftId: string };

const seedBrandContent = async (
  service: LocalDbClient,
  client: LocalDbClient,
  ownerId: string,
  label: string,
): Promise<BrandContent> => {
  const brand = await client
    .from("brands")
    .insert({ owner_id: ownerId, name: `Brand ${label}`, niche_prompt: `niche ${label}` })
    .select("id")
    .single();
  if (brand.error) throw new Error(`brand ${label}: ${brand.error.message}`);

  const topic = await client
    .from("topics")
    .insert({ brand_id: brand.data.id, title: `Topic ${label}` })
    .select("id")
    .single();
  if (topic.error) throw new Error(`topic ${label}: ${topic.error.message}`);

  // Drafts are created by writers (service role) only since 007.
  const draft = await service
    .from("drafts")
    .insert({
      owner_id: ownerId,
      brand_id: brand.data.id,
      topic_id: topic.data.id,
      channel: "blog",
      content: { markdown: `# ${label}` },
    })
    .select("id")
    .single();
  if (draft.error) throw new Error(`draft ${label}: ${draft.error.message}`);

  return { brandId: brand.data.id, topicId: topic.data.id, draftId: draft.data.id };
};

const idOf = (content: BrandContent, table: (typeof CONTENT_TABLES)[number]): string => {
  switch (table) {
    case "brands":
      return content.brandId;
    case "topics":
      return content.topicId;
    case "drafts":
      return content.draftId;
    default: {
      const unreachable: never = table;
      return unreachable;
    }
  }
};

describe("local DB guard", () => {
  it("accepts only loopback URLs", () => {
    expect(() => assertLocalUrl("http://127.0.0.1:55321")).not.toThrow();
    expect(() => assertLocalUrl("http://localhost:55321")).not.toThrow();
    expect(() => assertLocalUrl("https://abcd.supabase.co")).toThrow(/localhost/);
    expect(() => assertLocalUrl("http://127.0.0.1.example.com")).toThrow(/localhost/);
    expect(() => assertLocalUrl("not a url")).toThrow(/invalid URL/);
  });
});

const config = getLocalDbConfig();
const reachable = await isLocalDbReachable(config);

describe.skipIf(!reachable)("RLS on the local DB", () => {
  const service = createLocalServiceClient(config);
  const anon = createLocalAnonClient(config);

  let userA: TestUser | undefined;
  let userB: TestUser | undefined;
  let admin: TestUser | undefined;
  let contentA: BrandContent;
  let contentB: BrandContent;

  const a = (): TestUser => {
    if (!userA) throw new Error("user A not set up");
    return userA;
  };
  const b = (): TestUser => {
    if (!userB) throw new Error("user B not set up");
    return userB;
  };
  const adm = (): TestUser => {
    if (!admin) throw new Error("admin not set up");
    return admin;
  };

  beforeAll(async () => {
    [userA, userB, admin] = await Promise.all([
      createTestUser(service, config, "a"),
      createTestUser(service, config, "b"),
      createTestUser(service, config, "admin"),
    ]);

    // A writes brands / topics through their own session (proves owners can insert); B's data is arranged via service role.
    contentA = await seedBrandContent(service, a().client, a().id, "A");
    contentB = await seedBrandContent(service, service, b().id, "B");

    const promoted = await service.from("profiles").update({ role: "admin" }).eq("id", adm().id);
    if (promoted.error) throw new Error(`promote admin: ${promoted.error.message}`);
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await deleteTestUsers(service, [userA, userB, admin]);
  }, SETUP_TIMEOUT_MS);

  it("has RLS enabled on every public table", async () => {
    const { data, error } = await service.rpc("rls_status");
    expect(error).toBeNull();
    const rows = data ?? [];
    expect(rows.map((row) => row.table_name)).toEqual(expect.arrayContaining([...PUBLIC_TABLES]));
    expect(rows.filter((row) => !row.rls_enabled)).toEqual([]);
  });

  it("keeps rls_status() service-role only", async () => {
    const { error } = await a().client.rpc("rls_status");
    expect(error?.code).toBe(INSUFFICIENT_PRIVILEGE);
  });

  describe("profiles", () => {
    it("creates a 'user' profile on sign-up", async () => {
      const { data, error } = await service.from("profiles").select("id, role").eq("id", a().id).single();
      expect(error).toBeNull();
      expect(data).toEqual({ id: a().id, role: "user" });
    });

    it("lets a user see only their own profile", async () => {
      const { data, error } = await a().client.from("profiles").select("id");
      expect(error).toBeNull();
      expect(data).toEqual([{ id: a().id }]);
    });

    it("lets an admin see all profiles", async () => {
      const { data, error } = await adm()
        .client.from("profiles")
        .select("id")
        .in("id", [a().id, b().id]);
      expect(error).toBeNull();
      expect(data).toHaveLength(2);
    });

    it("lets a user change their display_name but not their role", async () => {
      const renamed = await a()
        .client.from("profiles")
        .update({ display_name: "Owner A" })
        .eq("id", a().id)
        .select("display_name");
      expect(renamed.error).toBeNull();
      expect(renamed.data).toEqual([{ display_name: "Owner A" }]);

      const raised = await a().client.from("profiles").update({ role: "super_admin" }).eq("id", a().id);
      expect(raised.error?.code).toBe(INSUFFICIENT_PRIVILEGE);

      const { data } = await service.from("profiles").select("role").eq("id", a().id).single();
      expect(data?.role).toBe("user");
    });

    it("doesn't let a user rename someone else", async () => {
      const { data, error } = await a()
        .client.from("profiles")
        .update({ display_name: "hijacked" })
        .eq("id", b().id)
        .select("id");
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });
  });

  describe.each(CONTENT_TABLES)("%s isolation", (table) => {
    it("user A can read their own row but not B's", async () => {
      const own = await a().client.from(table).select("id").eq("id", idOf(contentA, table));
      expect(own.data).toHaveLength(1);

      const other = await a().client.from(table).select("id").eq("id", idOf(contentB, table));
      expect(other.error).toBeNull();
      expect(other.data).toEqual([]);
    });

    it("user A can't update or delete B's row", async () => {
      const id = idOf(contentB, table);

      const updated = await (table === "brands"
        ? a().client.from("brands").update({ name: "hijacked" }).eq("id", id).select("id")
        : table === "topics"
          ? a().client.from("topics").update({ title: "hijacked" }).eq("id", id).select("id")
          : a().client.from("drafts").update({ status: "approved" }).eq("id", id).select("id"));
      expect(updated.error).toBeNull();
      expect(updated.data).toEqual([]);

      const deleted = await a().client.from(table).delete().eq("id", id).select("id");
      if (table === "drafts") {
        // Owners can't delete drafts at all (007): no DELETE grant.
        expect(deleted.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
      } else {
        expect(deleted.error).toBeNull();
        expect(deleted.data).toEqual([]);
      }

      const still = await service.from(table).select("id").eq("id", id);
      expect(still.data).toHaveLength(1);
    });

    it("an admin can read both A's and B's rows", async () => {
      const { data, error } = await adm()
        .client.from(table)
        .select("id")
        .in("id", [idOf(contentA, table), idOf(contentB, table)]);
      expect(error).toBeNull();
      expect(data).toHaveLength(2);
    });

    it("anon can read nothing", async () => {
      const { data, error } = await anon.from(table).select("id");
      expect(error?.code).toBe(INSUFFICIENT_PRIVILEGE);
      expect(data).toBeNull();
    });
  });

  describe("writes into someone else's brand", () => {
    it("rejects a brand owned by B", async () => {
      const { error } = await a()
        .client.from("brands")
        .insert({ owner_id: b().id, name: "fake", niche_prompt: "x" });
      expect(error?.code).toBe(INSUFFICIENT_PRIVILEGE);
    });

    it("rejects a topic in B's brand", async () => {
      const { error } = await a()
        .client.from("topics")
        .insert({ brand_id: contentB.brandId, title: "fake" });
      expect(error?.code).toBe(INSUFFICIENT_PRIVILEGE);
    });

    it("rejects a draft in B's brand", async () => {
      const { error } = await a().client.from("drafts").insert({
        owner_id: a().id,
        brand_id: contentB.brandId,
        topic_id: contentB.topicId,
        channel: "blog",
        content: {},
      });
      expect(error?.code).toBe(INSUFFICIENT_PRIVILEGE);
    });

    it("rejects any draft a user inserts directly, even in their own brand", async () => {
      const { error } = await a().client.from("drafts").insert({
        owner_id: a().id,
        brand_id: contentA.brandId,
        topic_id: contentA.topicId,
        channel: "blog",
        content: {},
      });
      expect(error?.code).toBe(INSUFFICIENT_PRIVILEGE);
    });

    it("rejects a draft in A's brand that points at B's topic (even from the service role)", async () => {
      // Not a live status, so the one-live-draft index doesn't answer first.
      const { error } = await service.from("drafts").insert({
        owner_id: a().id,
        brand_id: contentA.brandId,
        topic_id: contentB.topicId,
        channel: "blog",
        content: {},
        status: "rejected",
      });
      expect(error?.code).toBe(FOREIGN_KEY_VIOLATION);
    });

    it("rejects moving A's brand to B", async () => {
      const { error } = await a()
        .client.from("brands")
        .update({ owner_id: b().id })
        .eq("id", contentA.brandId);
      expect(error?.code).toBe(INSUFFICIENT_PRIVILEGE);
    });

    it("rejects a scout schedule and a module row in B's brand", async () => {
      const schedule = await a()
        .client.from("scout_schedules")
        .insert({ brand_id: contentB.brandId, cron: "0 7 * * *", sources: {} });
      expect(schedule.error?.code).toBe(INSUFFICIENT_PRIVILEGE);

      const moduleRow = await a()
        .client.from("brand_modules")
        .insert({ brand_id: contentB.brandId, module: "blog_writer", enabled: true });
      expect(moduleRow.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
    });

    it("keeps admins read-only on other owners' rows", async () => {
      const { data, error } = await adm()
        .client.from("brands")
        .update({ name: "admin edit" })
        .eq("id", contentB.brandId)
        .select("id");
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });
  });

  describe("telegram_links", () => {
    it("can't be inserted by a user, only by the service role", async () => {
      const own = await a().client.from("telegram_links").insert({ owner_id: a().id, chat_id: 1 });
      expect(own.error?.code).toBe(INSUFFICIENT_PRIVILEGE);

      const linked = await service.from("telegram_links").insert([
        { owner_id: a().id, chat_id: 101 },
        { owner_id: b().id, chat_id: 202 },
      ]);
      expect(linked.error).toBeNull();
    });

    it("shows a user only their own link and lets them unlink it", async () => {
      const visible = await a().client.from("telegram_links").select("owner_id");
      expect(visible.data).toEqual([{ owner_id: a().id }]);

      const othersDeleted = await a()
        .client.from("telegram_links")
        .delete()
        .eq("owner_id", b().id)
        .select("owner_id");
      expect(othersDeleted.data).toEqual([]);

      const ownDeleted = await a()
        .client.from("telegram_links")
        .delete()
        .eq("owner_id", a().id)
        .select("owner_id");
      expect(ownDeleted.data).toEqual([{ owner_id: a().id }]);
    });
  });
});
