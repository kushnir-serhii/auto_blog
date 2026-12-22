import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { jobIdForRun } from "@/lib/db/jobs";
import { runPingJob } from "@/lib/llm/ping";
import type { Database } from "@/lib/supabase/database.types";
import { configureUsageSink } from "@/lib/usage/configure-usage-sink";
import { usdToCoins } from "@/lib/usage/cost";
import { getMemoryUsageSink, getUsageSink, setUsageSink } from "@/lib/usage/record-usage";
import type { UsageEvent } from "@/lib/usage/record-usage";
import { SupabaseUsageSink, toUsageEventRow, UsageWriteError } from "@/lib/usage/supabase-usage-sink";

// Unit batch for coins-from-USD, the usage sinks and the example job without a DB.
// The DB-backed side (usage_events rows, ledger) is in src/lib/db/ledger.test.ts.

const OWNER_ID = "6f1c1d1e-9a43-4b8e-8f43-2b7f3c0e9a11";
const JOB_ID = "0b6f3a52-1c3e-4d7a-9e1f-5a2b8c4d6e70";

const event = (overrides: Partial<UsageEvent> = {}): UsageEvent => ({
  jobId: JOB_ID,
  ownerId: OWNER_ID,
  provider: "anthropic",
  model: "claude-haiku-5-5",
  units: { inputTokens: 10, outputTokens: 5, mode: "fixture" },
  costUsd: 0.00004,
  ...overrides,
});

// Minimal stand-in for the one supabase-js call the sink makes: from(table).insert(row).
const fakeClient = (result: { error: { message: string; code: string } | null }) => {
  const insert = vi.fn(async () => result);
  const from = vi.fn(() => ({ insert }));
  // Cast: the sink only uses from().insert(); a full SupabaseClient isn't needed for this test.
  const client = { from } as unknown as SupabaseClient<Database>;
  return { client, from, insert };
};

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  for (const name of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) {
    vi.stubEnv(name, "");
  }
  getMemoryUsageSink().clear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  setUsageSink(getMemoryUsageSink());
});

describe("usdToCoins (1 coin = $0.01 retail, 3× provider cost)", () => {
  it("matches the coins-and-costs.md price table", () => {
    expect(usdToCoins(0.2)).toBe(60); // deep research
    expect(usdToCoins(0.4)).toBe(120); // Veo Lite 8 s
    expect(usdToCoins(3.2)).toBe(960); // Veo premium 8 s
    expect(usdToCoins(0.03)).toBe(9);
  });

  it("rounds up and never adds a coin from float noise", () => {
    expect(usdToCoins(0.031)).toBe(10); // 9.3 → 10
    expect(usdToCoins(0.07)).toBe(21); // 0.07 × 300 is 21.000000000000004 in floats
    expect(usdToCoins(0.01)).toBe(3);
    expect(usdToCoins(0.02155)).toBe(7); // 6.465 → 7
  });

  it("charges at least 1 coin for any non-zero cost and 0 for free calls", () => {
    expect(usdToCoins(0.00001)).toBe(1);
    expect(usdToCoins(0.000001)).toBe(1); // below numeric(10,5) precision, still paid
    expect(usdToCoins(0)).toBe(0);
  });

  it("rejects negative and non-finite costs", () => {
    expect(() => usdToCoins(-0.01)).toThrow(RangeError);
    expect(() => usdToCoins(Number.NaN)).toThrow(RangeError);
    expect(() => usdToCoins(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("Supabase usage sink", () => {
  it("maps an event to a usage_events row with coins from the cost", () => {
    expect(toUsageEventRow(event({ costUsd: 0.031 }))).toEqual({
      job_id: JOB_ID,
      owner_id: OWNER_ID,
      provider: "anthropic",
      model: "claude-haiku-5-5",
      units: { inputTokens: 10, outputTokens: 5, mode: "fixture" },
      cost_usd: 0.031,
      coins: 10,
    });
  });

  it("rejects events that can't be stored (non-uuid ids, negative cost)", () => {
    expect(() => toUsageEventRow(event({ jobId: "job-1" }))).toThrow(z.ZodError);
    expect(() => toUsageEventRow(event({ ownerId: "" }))).toThrow(z.ZodError);
    expect(() => toUsageEventRow(event({ costUsd: -1 }))).toThrow(z.ZodError);
  });

  it("inserts one row per event and surfaces insert errors", async () => {
    const ok = fakeClient({ error: null });
    await new SupabaseUsageSink(ok.client).recordUsage(event());
    expect(ok.from).toHaveBeenCalledWith("usage_events");
    expect(ok.insert).toHaveBeenCalledOnce();
    expect(ok.insert).toHaveBeenCalledWith(toUsageEventRow(event()));

    const failing = fakeClient({ error: { message: "violates foreign key", code: "23503" } });
    await expect(new SupabaseUsageSink(failing.client).recordUsage(event())).rejects.toBeInstanceOf(
      UsageWriteError,
    );
  });
});

describe("configureUsageSink", () => {
  it("uses the memory sink without service env", () => {
    const configured = configureUsageSink();
    expect(configured.kind).toBe("memory");
    expect(getUsageSink()).toBe(getMemoryUsageSink());
  });

  it("uses the Supabase sink when a service client exists", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:55321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-key");

    const configured = configureUsageSink();
    expect(configured.kind).toBe("supabase");
    expect(getUsageSink()).toBeInstanceOf(SupabaseUsageSink);
  });

  it("falls back to memory with Supabase env but no service role key", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:55321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
    expect(configureUsageSink().kind).toBe("memory");
  });
});

describe("example job without Supabase", () => {
  it("runs on the memory sink with a random job id and one usage event", async () => {
    const result = await runPingJob({ ownerId: OWNER_ID, topic: "evening calm" });

    expect(result.sink).toBe("memory");
    expect(result.data.reply).toBe("pong");
    expect(z.uuid().safeParse(result.jobId).success).toBe(true);
    expect(result.coins).toBe(usdToCoins(result.costUsd));

    const events = getMemoryUsageSink().events;
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ jobId: result.jobId, ownerId: OWNER_ID, costUsd: result.costUsd });
  });

  it("keeps a fixed job id and validates the payload", async () => {
    const result = await runPingJob({ ownerId: OWNER_ID, topic: "sleep", jobId: JOB_ID });
    expect(result.jobId).toBe(JOB_ID);
    await expect(runPingJob({ ownerId: "not-a-uuid", topic: "x" })).rejects.toBeInstanceOf(z.ZodError);
  });
});

describe("jobIdForRun", () => {
  it("gives every Trigger.dev run one stable, valid uuid", () => {
    const first = jobIdForRun("run_abc123");
    expect(jobIdForRun("run_abc123")).toBe(first);
    expect(jobIdForRun("run_abc124")).not.toBe(first);
    expect(z.uuid().safeParse(first).success).toBe(true);
    expect(first[14]).toBe("5");
  });
});
