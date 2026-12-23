import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { readScoutRunStats } from "@/features/scout/run-stats";
import type { ScoutRunStats } from "@/features/scout/run-stats";
import { getCurrentUser } from "@/lib/auth/current-user";
import type { BrandResult } from "@/lib/db/brands";
import type { JobStatus } from "@/lib/db/jobs";
import { JOB_STATUSES } from "@/lib/db/jobs";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

// Topic Scout reads for the brand page (004), app side. Uses the cookie-bound server client, so RLS
// applies; rows are still filtered by owner_id because admins can read every owner's jobs. Reads
// cookies: call only inside <Suspense> or from server actions. The `...For(client, ownerId, ...)`
// core takes the client explicitly so local DB tests can run it as a signed-in user.
// Task-side writes live in `@/lib/db/scout-tasks` (service client).

type DbClient = SupabaseClient<Database>;

export type ScoutResult<T> = BrandResult<T>;
type CoreResult<T> = Exclude<ScoutResult<T>, { status: "not_configured" }>;

export type LastScoutRun = {
  jobId: string;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  // Topics saved by this run (topics.job_id).
  topicsFound: number;
  // Sum of the run's usage_events.cost_usd.
  costUsd: number;
  // jobs.result read leniently: null while running or when the stored value doesn't match.
  stats: ScoutRunStats | null;
  error: string | null;
};

const NOT_SIGNED_IN = "You're signed out. Sign in again.";
const LOAD_FAILED = "Couldn't load the last scout run. Check the connection and try again.";

const statusSchema = z.enum(JOB_STATUSES);

export const getLastScoutRunFor = async (
  client: DbClient,
  ownerId: string,
  brandId: string,
): Promise<CoreResult<{ run: LastScoutRun | null }>> => {
  if (!z.uuid().safeParse(brandId).success) return { status: "not_found" };
  try {
    const brand = await client.from("brands").select("id").eq("id", brandId).eq("owner_id", ownerId).maybeSingle();
    if (brand.error) throw new Error(brand.error.message);
    if (!brand.data) return { status: "not_found" };

    const job = await client
      .from("jobs")
      .select("id, status, created_at, updated_at, result, error")
      .eq("owner_id", ownerId)
      .eq("brand_id", brandId)
      .eq("kind", "scout")
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (job.error) throw new Error(job.error.message);
    if (!job.data) return { status: "ok", run: null };

    const [topics, usage] = await Promise.all([
      client.from("topics").select("id", { count: "exact", head: true }).eq("job_id", job.data.id),
      client.from("usage_events").select("cost_usd").eq("job_id", job.data.id).eq("owner_id", ownerId),
    ]);
    if (topics.error) throw new Error(topics.error.message);
    if (usage.error) throw new Error(usage.error.message);

    const costUsd = usage.data.reduce((sum, row) => sum + Number(row.cost_usd), 0);
    return {
      status: "ok",
      run: {
        jobId: job.data.id,
        status: statusSchema.parse(job.data.status),
        createdAt: job.data.created_at,
        updatedAt: job.data.updated_at,
        topicsFound: topics.count ?? 0,
        // Rounded to the column's 5 decimals so float sums read cleanly.
        costUsd: Math.round(costUsd * 100_000) / 100_000,
        stats: readScoutRunStats(job.data.result),
        error: job.data.error,
      },
    };
  } catch (error) {
    console.error("getLastScoutRun failed:", error instanceof Error ? error.message : "unknown error");
    return { status: "error", message: LOAD_FAILED };
  }
};

export const getLastScoutRun = async (brandId: string): Promise<ScoutResult<{ run: LastScoutRun | null }>> => {
  // Request-time APIs (cookies) run outside the core's try so Next's prerender signals pass through.
  const client = await createSupabaseServerClient();
  if (!client) return { status: "not_configured" };
  const user = await getCurrentUser();
  if (!user) return { status: "error", message: NOT_SIGNED_IN };
  return getLastScoutRunFor(client, user.id, brandId);
};
