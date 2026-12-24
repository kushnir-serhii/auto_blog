import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { STUCK_JOB_AFTER_MS } from "@/features/scout/dispatch-due-scouts";
import { parseFocus } from "@/features/scout/focus";
import { runScoutJob, SCOUT_EST_COINS } from "@/features/scout/run-scout-job";
import type { ScoutJobDeps } from "@/features/scout/run-scout-job";
import { SEARCH_MESSAGES, searchErrorMessage } from "@/features/scout/search-now-state";
import type { StartScoutRunState } from "@/features/scout/search-now-state";
import { getBrandFor } from "@/lib/db/brands";
import { createJob, isActiveScoutConflict, setJobStatus } from "@/lib/db/jobs";
import { getScoutRunFor } from "@/lib/db/scout";
import { failStuckScoutJob, getLatestScoutJob } from "@/lib/db/scout-tasks";
import type { Database } from "@/lib/supabase/database.types";
import { setUsageSink } from "@/lib/usage/record-usage";
import { SupabaseUsageSink } from "@/lib/usage/supabase-usage-sink";

// Core of the Search now action (spec 004 slice 7), testable with explicit clients:
// - `user` is the signed-in owner's client (RLS): the brand must be theirs, so the service role never
//   runs for someone else's brand;
// - `admin` is the service-role client: jobs, topics, ledger and usage writes.
// Refuses while the brand's newest scout job is queued / running and changed < 15 min ago, and when
// the saved schedule has no sources. An older queued / running job is stuck (like the dispatcher): it
// is marked failed ("stuck") first, since the DB allows one queued / running scout job per brand
// (006). A concurrent start that loses that race (23505 on jobs_one_active_scout_per_brand, on either
// path) reads as "already running".
// With `deps.trigger` (Trigger.dev env set) the job row is created first, so polling sees it queued
// at once, then `scout-run` is queued with the job id; otherwise the same pipeline runs inline.
// `options.focus` (006) steers this run only: blank = none, over 300 chars is refused with a readable
// message; it travels in the payload (so Trigger.dev retries reuse it) or straight to runScoutJob, and
// it counts as a source (a focus run of a brand without saved sources is allowed).

type DbClient = SupabaseClient<Database>;

export type ScoutRunPayload = { brandId: string; jobId: string; focus?: string };

export type StartScoutRunClients = { user: DbClient; admin: DbClient };

export type StartScoutRunOptions = {
  // The owner's focus for this run (untrusted form input; validated here).
  focus?: unknown;
};

export type StartScoutRunDeps = {
  // Queues `scout-run` on Trigger.dev (idempotency key = job id). Unset = run inline.
  trigger?: (payload: ScoutRunPayload) => Promise<void>;
  // Passed to runScoutJob on the inline path (tests: no-network transports).
  run?: ScoutJobDeps;
  newJobId?: () => string;
  now?: () => Date;
};

const logFailure = (step: string, error: unknown): void => {
  // Name and message only: scout / DB / embedding errors never carry keys or request bodies.
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : "unknown error";
  console.error(`${step} failed:`, detail);
};

const isInProgress = (job: { status: string }): boolean => job.status === "queued" || job.status === "running";

const isStuck = (job: { updatedAt: string }, now: Date): boolean => now.getTime() - Date.parse(job.updatedAt) >= STUCK_JOB_AFTER_MS;

export const startScoutRunFor = async (
  clients: StartScoutRunClients,
  ownerId: string,
  brandId: string,
  deps: StartScoutRunDeps = {},
  options: StartScoutRunOptions = {},
): Promise<StartScoutRunState> => {
  const { user, admin } = clients;
  const parsedFocus = parseFocus(options.focus);
  if (!parsedFocus.ok) return { status: "error", message: parsedFocus.message };
  const { focus } = parsedFocus;
  const brand = await getBrandFor(user, ownerId, brandId);
  if (brand.status === "not_found") return { status: "error", message: SEARCH_MESSAGES.notFound };
  if (brand.status === "error") return { status: "error", message: brand.message };
  if ((brand.brand.schedule?.sourceCount ?? 0) === 0 && !focus) return { status: "error", message: SEARCH_MESSAGES.noSources };

  const now = deps.now?.() ?? new Date();
  const jobId = (deps.newJobId ?? randomUUID)();

  try {
    const latest = await getLatestScoutJob(admin, brandId);
    if (latest && isInProgress(latest)) {
      if (!isStuck(latest, now)) return { status: "error", message: SEARCH_MESSAGES.alreadyRunning };
      const staleBefore = new Date(now.getTime() - STUCK_JOB_AFTER_MS).toISOString();
      // Not failed = the job moved on since it was read. Go on: if it is still active, the unique
      // index refuses the new job below (→ already running); if it finished, the new run is fine.
      await failStuckScoutJob(admin, latest.id, staleBefore);
    }

    if (deps.trigger) {
      // scout-run's createJob is idempotent with the same id, so creating the row here is safe.
      await createJob(admin, { id: jobId, ownerId, brandId, kind: "scout", estCoins: SCOUT_EST_COINS });
      try {
        await deps.trigger({ brandId, jobId, ...(focus ? { focus } : {}) });
      } catch (error) {
        await setJobStatus(admin, jobId, "failed", "trigger failed").catch(() => undefined);
        throw error;
      }
      return { status: "started", jobId };
    }

    // The Next server process always writes to the same database, so pointing the module-wide usage
    // sink at it is fine (configure-usage-sink is task-only and lint-blocked here).
    setUsageSink(new SupabaseUsageSink(admin));
    await runScoutJob({ brandId, ownerId, jobId, focus }, admin, deps.run);
  } catch (error) {
    if (isActiveScoutConflict(error)) return { status: "error", message: SEARCH_MESSAGES.alreadyRunning };
    logFailure("startScoutRun", error);
    return { status: "error", message: searchErrorMessage(error) };
  }

  const run = await getScoutRunFor(user, ownerId, brandId, jobId);
  // The run finished but couldn't be read back: let the client poll it instead.
  if (run.status !== "ok" || !run.run) return { status: "started", jobId };
  return { status: "finished", jobId, run: run.run };
};
