import "server-only";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/current-user";
import type { AppRole } from "@/lib/auth/roles";
import { getCoinBalance } from "@/lib/db/coins";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

// Read-only usage data for the signed-in owner (Usage page). Uses the cookie-bound server client,
// so RLS applies; rows are still filtered by owner_id because admins can read every owner's rows.
// Reads cookies: call only inside <Suspense>.

type UsageEventRow = Database["public"]["Tables"]["usage_events"]["Row"];

export type UsageResult<T> =
  | ({ status: "ok" } & T)
  | { status: "not_configured" }
  | { status: "error"; message: string };

export type UsageSummary = {
  role: AppRole;
  // Raw ledger balance. super_admin has no limit and can go negative; the UI decides what to show.
  balance: number;
  monthStart: string;
  costUsd: number;
  coins: number;
  calls: number;
};

const unitsSchema = z
  .object({
    inputTokens: z.number().nonnegative().optional(),
    outputTokens: z.number().nonnegative().optional(),
    webSearches: z.number().nonnegative().optional(),
    mode: z.enum(["live", "fixture"]).optional(),
  })
  .catch({});

export type UsageEventUnits = z.infer<typeof unitsSchema>;

export type UsageEventItem = Pick<UsageEventRow, "id" | "provider" | "model" | "coins"> & {
  createdAt: string;
  costUsd: number;
  jobKind: string | null;
  units: UsageEventUnits;
};

export type UsageEventsPage = {
  events: UsageEventItem[];
  page: number;
  pageSize: number;
  total: number;
};

const NOT_SIGNED_IN = "You're signed out. Sign in again to see usage.";
const LOAD_FAILED = "Couldn't load usage. Check the connection and try again.";
// PostgREST returns at most 1,000 rows per request (supabase/config.toml max_rows).
const SUM_CHUNK = 1_000;
// Safety stop for the in-app month sum (50k calls); a SQL aggregate replaces this later.
const SUM_MAX_CHUNKS = 50;
// cost_usd is numeric(10,5): sum in 1e-5 steps so float error never adds up.
const COST_SCALE = 100_000;

// First instant of the current calendar month in UTC.
export const utcMonthStart = (now: Date): Date => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

const toCost = (value: unknown): number => {
  const parsed = z.coerce.number().finite().safeParse(value);
  return parsed.success ? parsed.data : 0;
};

const jobKindSchema = z.object({ kind: z.string() }).nullable().catch(null);

const getContext = async () => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "not_configured" } as const;
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: NOT_SIGNED_IN } as const;
  return { status: "ok", supabase, user } as const;
};

// Request-time APIs (cookies, connection) run outside the try so Next's prerender signals pass through.
export const getUsageSummary = async (): Promise<UsageResult<UsageSummary>> => {
  const context = await getContext();
  if (context.status !== "ok") return context;
  const { supabase, user } = context;
  try {
    const monthStart = utcMonthStart(new Date()).toISOString();

    const sumMonth = async () => {
      let costUnits = 0;
      let coins = 0;
      let calls = 0;
      for (let chunk = 0; chunk < SUM_MAX_CHUNKS; chunk += 1) {
        const from = chunk * SUM_CHUNK;
        const { data, error } = await supabase
          .from("usage_events")
          .select("cost_usd, coins")
          .eq("owner_id", user.id)
          .gte("created_at", monthStart)
          .order("id", { ascending: true })
          .range(from, from + SUM_CHUNK - 1);
        if (error) throw new Error(error.message);
        for (const row of data) {
          costUnits += Math.round(toCost(row.cost_usd) * COST_SCALE);
          coins += row.coins;
        }
        calls += data.length;
        if (data.length < SUM_CHUNK) break;
      }
      return { costUsd: costUnits / COST_SCALE, coins, calls };
    };

    const [totals, balance] = await Promise.all([sumMonth(), getCoinBalance(supabase, user.id)]);
    return { status: "ok", role: user.role, balance, monthStart, ...totals };
  } catch (error) {
    console.error("getUsageSummary failed:", error instanceof Error ? error.message : "unknown error");
    return { status: "error", message: LOAD_FAILED };
  }
};

const pageInputSchema = z.object({
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1).max(100),
});

// Newest first. A page past the end returns no events with the real total, so the UI can link back.
export const getUsageEvents = async (input: { page: number; pageSize: number }): Promise<UsageResult<UsageEventsPage>> => {
  const { page, pageSize } = pageInputSchema.parse(input);
  const context = await getContext();
  if (context.status !== "ok") return context;
  const { supabase, user } = context;
  try {

    const from = (page - 1) * pageSize;
    const { data, error, count } = await supabase
      .from("usage_events")
      .select("id, created_at, provider, model, units, cost_usd, coins, jobs(kind)", { count: "exact" })
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) {
      // PGRST103: range starts past the last row (e.g. ?page=99). Count separately.
      if (error.code !== "PGRST103") throw new Error(error.message);
      const head = await supabase
        .from("usage_events")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", user.id);
      if (head.error) throw new Error(head.error.message);
      return { status: "ok", events: [], page, pageSize, total: head.count ?? 0 };
    }

    const events = data.map(
      (row): UsageEventItem => ({
        id: row.id,
        createdAt: row.created_at,
        provider: row.provider,
        model: row.model,
        coins: row.coins,
        costUsd: toCost(row.cost_usd),
        jobKind: jobKindSchema.parse(row.jobs)?.kind ?? null,
        units: unitsSchema.parse(row.units),
      }),
    );
    return { status: "ok", events, page, pageSize, total: count ?? events.length };
  } catch (error) {
    console.error("getUsageEvents failed:", error instanceof Error ? error.message : "unknown error");
    return { status: "error", message: LOAD_FAILED };
  }
};
