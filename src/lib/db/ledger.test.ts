import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { chargeCoins, CoinLedgerError, getCoinBalance, grantCoins, holdCoins, releaseCoins } from "@/lib/db/coins";
import { createJob, JobWriteError, setJobStatus } from "@/lib/db/jobs";
import {
  createLocalAnonClient,
  createLocalServiceClient,
  getLocalDbConfig,
  isLocalDbReachable,
} from "@/lib/db/test-utils/local-db";
import type { LocalDbClient } from "@/lib/db/test-utils/local-db";
import { createTestUser, deleteTestUsers } from "@/lib/db/test-utils/test-users";
import type { TestUser } from "@/lib/db/test-utils/test-users";
import { runPingJob, pingOutputSchema } from "@/lib/llm/ping";
import { runLlmWithUsage } from "@/lib/llm/run-llm-with-usage";
import { usdToCoins } from "@/lib/usage/cost";
import { getMemoryUsageSink, setUsageSink } from "@/lib/usage/record-usage";
import { SupabaseUsageSink } from "@/lib/usage/supabase-usage-sink";

// Jobs, usage_events and the coin ledger on the local Supabase stack (`pnpm db:start`);
// skipped, not failed, when it isn't reachable.

const INSUFFICIENT_PRIVILEGE = "42501";
const FOREIGN_KEY_VIOLATION = "23503";
const SETUP_TIMEOUT_MS = 30_000;

const config = getLocalDbConfig();
const reachable = await isLocalDbReachable(config);

type LedgerRow = { kind: string; coins: number };

const READ_TABLES = ["jobs", "usage_events", "coin_ledger", "coin_balances"] as const;
type ReadTable = (typeof READ_TABLES)[number];

// owner_id of every row the client can see in `table`, filtered to `owners`; one branch per
// relation so each query keeps its own row type.
const visibleOwners = async (client: LocalDbClient, table: ReadTable, owners: string[]) => {
  const query = (() => {
    switch (table) {
      case "jobs":
        return client.from("jobs").select("owner_id").in("owner_id", owners);
      case "usage_events":
        return client.from("usage_events").select("owner_id").in("owner_id", owners);
      case "coin_ledger":
        return client.from("coin_ledger").select("owner_id").in("owner_id", owners);
      case "coin_balances":
        return client.from("coin_balances").select("owner_id").in("owner_id", owners);
      default: {
        const unreachable: never = table;
        return unreachable;
      }
    }
  })();
  const { data, error } = await query;
  return { owners: data ? new Set(data.map((row) => row.owner_id)) : null, error };
};

describe.skipIf(!reachable)("jobs, usage and coin ledger on the local DB", () => {
  const service = createLocalServiceClient(config);
  const anon = createLocalAnonClient(config);

  let userA: TestUser | undefined;
  let userB: TestUser | undefined;
  let owner: TestUser | undefined;
  let admin: TestUser | undefined;

  const need = (user: TestUser | undefined, label: string): TestUser => {
    if (!user) throw new Error(`${label} not set up`);
    return user;
  };
  const a = () => need(userA, "user A");
  const b = () => need(userB, "user B");
  const sa = () => need(owner, "super_admin");
  const adm = () => need(admin, "admin");

  const newJob = async (ownerId: string): Promise<string> =>
    (await createJob(service, { ownerId, kind: "example", estCoins: 5 })).id;

  const ledgerFor = async (jobId: string): Promise<LedgerRow[]> => {
    const { data, error } = await service.from("coin_ledger").select("kind, coins").eq("job_id", jobId).order("id");
    if (error) throw new Error(error.message);
    return data;
  };

  const balance = (ownerId: string): Promise<number> => getCoinBalance(service, ownerId);

  const promote = async (client: LocalDbClient, id: string, role: "admin" | "super_admin") => {
    const { error } = await client.from("profiles").update({ role }).eq("id", id);
    if (error) throw new Error(`promote ${role}: ${error.message}`);
  };

  beforeAll(async () => {
    [userA, userB, owner, admin] = await Promise.all([
      createTestUser(service, config, "ledger-a"),
      createTestUser(service, config, "ledger-b"),
      createTestUser(service, config, "ledger-owner"),
      createTestUser(service, config, "ledger-admin"),
    ]);
    await promote(service, sa().id, "super_admin");
    await promote(service, adm().id, "admin");
    await grantCoins(service, { ownerId: a().id, coins: 100, note: "test grant" });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await deleteTestUsers(service, [userA, userB, owner, admin]);
  }, SETUP_TIMEOUT_MS);

  describe("hold → charge → release", () => {
    it("holds 20, charges 7 and releases the hold: 100 → 93", async () => {
      expect(await balance(a().id)).toBe(100);
      const jobId = await newJob(a().id);

      const held = await holdCoins(service, { ownerId: a().id, jobId, coins: 20 });
      expect(held.ok).toBe(true);
      expect(await balance(a().id)).toBe(80);

      expect(await chargeCoins(service, { jobId, coins: 7 })).toEqual({ settled: true });
      expect(await balance(a().id)).toBe(93);
      expect(await ledgerFor(jobId)).toEqual([
        { kind: "hold", coins: -20 },
        { kind: "charge", coins: -7 },
        { kind: "release", coins: 20 },
      ]);
    });

    it("is idempotent per job: a second hold returns the first, a second charge does nothing", async () => {
      const jobId = await newJob(a().id);
      const first = await holdCoins(service, { ownerId: a().id, jobId, coins: 10 });
      const again = await holdCoins(service, { ownerId: a().id, jobId, coins: 10 });
      expect(again).toEqual(first);
      expect(await balance(a().id)).toBe(83);

      expect(await chargeCoins(service, { jobId, coins: 4 })).toEqual({ settled: true });
      expect(await chargeCoins(service, { jobId, coins: 4 })).toEqual({ settled: false });
      expect(await releaseCoins(service, jobId)).toEqual({ released: false });
      expect(await balance(a().id)).toBe(89);
      expect(await ledgerFor(jobId)).toHaveLength(3);
    });

    it("a zero-coin charge only releases the hold", async () => {
      const jobId = await newJob(a().id);
      await holdCoins(service, { ownerId: a().id, jobId, coins: 5 });
      expect(await chargeCoins(service, { jobId, coins: 0 })).toEqual({ settled: true });
      expect(await ledgerFor(jobId)).toEqual([
        { kind: "hold", coins: -5 },
        { kind: "release", coins: 5 },
      ]);
      expect(await balance(a().id)).toBe(89);
    });

    it("release on a failed job restores the hold, once", async () => {
      const jobId = await newJob(a().id);
      await holdCoins(service, { ownerId: a().id, jobId, coins: 30 });
      expect(await balance(a().id)).toBe(59);

      await setJobStatus(service, jobId, "failed", "provider timeout");
      expect(await releaseCoins(service, jobId)).toEqual({ released: true });
      expect(await releaseCoins(service, jobId)).toEqual({ released: false });
      expect(await chargeCoins(service, { jobId, coins: 3 })).toEqual({ settled: false });
      expect(await balance(a().id)).toBe(89);
    });

    it("release without a hold is a no-op; charge without a hold throws no_hold", async () => {
      const jobId = await newJob(a().id);
      expect(await releaseCoins(service, jobId)).toEqual({ released: false });
      await expect(chargeCoins(service, { jobId, coins: 1 })).rejects.toMatchObject({
        name: "CoinLedgerError",
        reason: "no_hold",
      });
    });

    it("rejects a hold on someone else's job", async () => {
      const jobId = await newJob(b().id);
      const call = holdCoins(service, { ownerId: a().id, jobId, coins: 1 });
      await expect(call).rejects.toBeInstanceOf(CoinLedgerError);
      await expect(call).rejects.toMatchObject({ reason: "job_not_found" });
    });
  });

  describe("balance checks", () => {
    it("fails a hold over the balance for a user with insufficient_coins", async () => {
      const before = await balance(a().id);
      const jobId = await newJob(a().id);
      expect(await holdCoins(service, { ownerId: a().id, jobId, coins: before + 1 })).toEqual({
        ok: false,
        reason: "insufficient_coins",
      });
      expect(await balance(a().id)).toBe(before);
      expect(await ledgerFor(jobId)).toEqual([]);
    });

    it("lets super_admin hold over the balance (usage still on the ledger)", async () => {
      const jobId = await newJob(sa().id);
      expect(await balance(sa().id)).toBe(0);
      const held = await holdCoins(service, { ownerId: sa().id, jobId, coins: 1000 });
      expect(held.ok).toBe(true);
      expect(await balance(sa().id)).toBe(-1000);
      await chargeCoins(service, { jobId, coins: 5 });
      expect(await balance(sa().id)).toBe(-5);
    });

    it("can't be overdrawn by concurrent holds (two holds of 60 on 100)", async () => {
      await grantCoins(service, { ownerId: b().id, coins: 100 });
      const [job1, job2] = await Promise.all([newJob(b().id), newJob(b().id)]);
      const results = await Promise.all([
        holdCoins(service, { ownerId: b().id, jobId: job1, coins: 60 }),
        holdCoins(service, { ownerId: b().id, jobId: job2, coins: 60 }),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: "insufficient_coins" }]);
      expect(await balance(b().id)).toBe(40);
    });
  });

  describe("append-only ledger", () => {
    it("rejects UPDATE, DELETE and direct INSERT even with the service role", async () => {
      const updated = await service.from("coin_ledger").update({ note: "edited" }).eq("owner_id", a().id);
      expect(updated.error?.code).toBe(INSUFFICIENT_PRIVILEGE);

      const deleted = await service.from("coin_ledger").delete().eq("owner_id", a().id);
      expect(deleted.error?.code).toBe(INSUFFICIENT_PRIVILEGE);

      const inserted = await service.from("coin_ledger").insert({ owner_id: a().id, kind: "grant", coins: 1000 });
      expect(inserted.error?.code).toBe(INSUFFICIENT_PRIVILEGE);

      expect(await balance(a().id)).toBe(89);
    });

    it("keeps the coin functions service-role only", async () => {
      const grant = await a().client.rpc("coin_grant", { p_owner: a().id, p_coins: 1000 });
      expect(grant.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
      const release = await anon.rpc("coin_release", { p_job: await newJob(a().id) });
      expect(release.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
    });

    it("still lets an account be deleted (its ledger goes with the profile)", async () => {
      const temp = await createTestUser(service, config, "ledger-temp");
      await grantCoins(service, { ownerId: temp.id, coins: 10 });
      const jobId = await newJob(temp.id);
      await holdCoins(service, { ownerId: temp.id, jobId, coins: 3 });

      const { error } = await service.auth.admin.deleteUser(temp.id);
      expect(error).toBeNull();
      const left = await service.from("coin_ledger").select("id").eq("owner_id", temp.id);
      expect(left.data).toEqual([]);
    });
  });

  describe("read access", () => {
    let jobA: string;
    let jobB: string;

    beforeAll(async () => {
      [jobA, jobB] = await Promise.all([newJob(a().id), newJob(b().id)]);
      const usage = await service.from("usage_events").insert([
        { job_id: jobA, owner_id: a().id, provider: "anthropic", model: "m", cost_usd: 0.001, coins: 1 },
        { job_id: jobB, owner_id: b().id, provider: "anthropic", model: "m", cost_usd: 0.001, coins: 1 },
      ]);
      if (usage.error) throw new Error(usage.error.message);
    });

    it.each(READ_TABLES)("%s: a user sees only their own rows", async (table) => {
      const { owners, error } = await visibleOwners(a().client, table, [a().id, b().id]);
      expect(error).toBeNull();
      expect(owners).toEqual(new Set([a().id]));
    });

    it.each(READ_TABLES)("%s: an admin sees everyone's rows", async (table) => {
      const { owners, error } = await visibleOwners(adm().client, table, [a().id, b().id]);
      expect(error).toBeNull();
      expect(owners).toEqual(new Set([a().id, b().id]));
    });

    it.each(READ_TABLES)("%s: anon reads nothing", async (table) => {
      const { owners, error } = await visibleOwners(anon, table, [a().id, b().id]);
      expect(error?.code).toBe(INSUFFICIENT_PRIVILEGE);
      expect(owners).toBeNull();
    });

    it("getCoinBalance with a user's session sees their own balance and 0 for others", async () => {
      expect(await getCoinBalance(a().client, a().id)).toBe(89);
      expect(await getCoinBalance(a().client, b().id)).toBe(0);
    });

    it("users can't write jobs or usage events", async () => {
      const job = await a().client.from("jobs").insert({ owner_id: a().id, kind: "example" });
      expect(job.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
      const status = await a().client.from("jobs").update({ status: "succeeded" }).eq("id", jobA).select("id");
      expect(status.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
      const usage = await a()
        .client.from("usage_events")
        .insert({ job_id: jobA, owner_id: a().id, provider: "x", model: "x", cost_usd: 0 });
      expect(usage.error?.code).toBe(INSUFFICIENT_PRIVILEGE);
    });

    it("keeps a usage event's owner equal to its job's owner", async () => {
      const { error } = await service
        .from("usage_events")
        .insert({ job_id: jobA, owner_id: b().id, provider: "x", model: "x", cost_usd: 0 });
      expect(error?.code).toBe(FOREIGN_KEY_VIOLATION);
    });
  });

  describe("jobs helpers", () => {
    it("creates a queued job and updates its status and error", async () => {
      const job = await createJob(service, { ownerId: a().id, kind: "scout", estCoins: 5 });
      expect(job).toMatchObject({ owner_id: a().id, kind: "scout", status: "queued", est_coins: 5, brand_id: null });

      await setJobStatus(service, job.id, "running");
      await setJobStatus(service, job.id, "failed", "x".repeat(5000));
      const { data } = await service.from("jobs").select("status, error, created_at, updated_at").eq("id", job.id).single();
      expect(data?.status).toBe("failed");
      expect(data?.error).toHaveLength(1000);
      expect(Date.parse(data?.updated_at ?? "")).toBeGreaterThan(Date.parse(data?.created_at ?? ""));
    });

    it("is idempotent with a fixed id and refuses another owner's id", async () => {
      const id = crypto.randomUUID();
      const first = await createJob(service, { id, ownerId: a().id, kind: "example" });
      const again = await createJob(service, { id, ownerId: a().id, kind: "example" });
      expect(again).toEqual(first);
      await expect(createJob(service, { id, ownerId: b().id, kind: "example" })).rejects.toBeInstanceOf(JobWriteError);
    });

    it("rejects a brand that belongs to another owner", async () => {
      const brand = await service
        .from("brands")
        .insert({ owner_id: b().id, name: "B brand", niche_prompt: "n" })
        .select("id")
        .single();
      if (brand.error) throw new Error(brand.error.message);
      await expect(
        createJob(service, { ownerId: a().id, brandId: brand.data.id, kind: "scout" }),
      ).rejects.toMatchObject({ code: FOREIGN_KEY_VIOLATION });
    });

    it("throws for an unknown job", async () => {
      await expect(setJobStatus(service, crypto.randomUUID(), "running")).rejects.toBeInstanceOf(JobWriteError);
    });
  });

  describe("usage events from LLM calls", () => {
    beforeEach(() => {
      vi.stubEnv("ANTHROPIC_API_KEY", "");
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      setUsageSink(getMemoryUsageSink());
    });

    it("one runLlmWithUsage call writes exactly one usage_events row linked to its job", async () => {
      setUsageSink(new SupabaseUsageSink(service));
      const jobId = await newJob(a().id);

      const result = await runLlmWithUsage({
        jobId,
        ownerId: a().id,
        task: "scout",
        fixture: "ping",
        schema: pingOutputSchema,
        maxTokens: 256,
        system: "sys",
        prompt: "hello",
      });
      expect(result.mode).toBe("fixture");

      const { data, error } = await service
        .from("usage_events")
        .select("job_id, owner_id, provider, model, cost_usd, coins, units")
        .eq("job_id", jobId);
      expect(error).toBeNull();
      expect(data).toHaveLength(1);
      expect(data?.[0]).toMatchObject({
        job_id: jobId,
        owner_id: a().id,
        provider: "anthropic",
        model: result.model,
        cost_usd: result.costUsd,
        coins: usdToCoins(result.costUsd),
        units: { mode: "fixture", task: "scout" },
      });
      expect(result.coins).toBe(data?.[0]?.coins);
    });

    it("the example job creates a jobs row, ends succeeded and logs one usage row", async () => {
      const result = await runPingJob({ ownerId: a().id, topic: "evening calm" }, service);
      expect(result.sink).toBe("supabase");

      const job = await service.from("jobs").select("owner_id, kind, status, error").eq("id", result.jobId).single();
      expect(job.data).toEqual({ owner_id: a().id, kind: "example", status: "succeeded", error: null });

      const usage = await service.from("usage_events").select("coins").eq("job_id", result.jobId);
      expect(usage.data).toEqual([{ coins: result.coins }]);
    });
  });
});
