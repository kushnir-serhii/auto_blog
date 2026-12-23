import type { SupabaseClient } from "@supabase/supabase-js";
import { jobIdForRun } from "@/lib/db/jobs";
import { failStuckScoutJob, getLatestScoutJob, listActiveSchedules } from "@/lib/db/scout-tasks";
import type { ActiveSchedule, LatestScoutJob } from "@/lib/db/scout-tasks";
import type { Database } from "@/lib/supabase/database.types";
import { DEFAULT_TIME_ZONE, isScheduleDue, isValidTimeZone, utcHourStart } from "@/features/scout/schedule-time";

// Hourly scout dispatcher (spec 004 slice 5): logic for the `scout-dispatch` task. Lists the active
// schedules, keeps the due ones and starts one `scout-run` per due brand for this UTC hour.
// - Job id and idempotency key are derived from brand + UTC hour, so a second dispatch in the same
//   hour (task retry, manual re-run) starts nothing new: it sees this hour's job and skips the brand,
//   and Trigger.dev's idempotency key covers the window before scout-run creates it. The jobs row is created by scout-run
//   (`createJob` is idempotent with the fixed id), not here.
// - A brand whose newest scout job is queued / running and changed less than 15 minutes ago is
//   skipped (a run takes ≤ 60 s plus retries). An older one is treated as stuck: it is marked failed
//   ("stuck") first, because the DB allows one queued / running scout job per brand (006), then a new
//   run starts. A stuck job that moved on meanwhile is left alone and the brand skipped as in
//   progress; a failed write skips the brand too (the next hour retries).

type DbClient = SupabaseClient<Database>;

export const STUCK_JOB_AFTER_MS = 15 * 60_000;

export type ScoutTriggerItem = {
  payload: { brandId: string; jobId: string };
  idempotencyKey: string;
};

// Starts the given runs (the task passes `scoutRunTask.batchTrigger`); never called with an empty list.
export type ScoutTrigger = (items: ScoutTriggerItem[]) => Promise<void>;

export type DispatchDb = {
  listActiveSchedules: (client: DbClient) => Promise<ActiveSchedule[]>;
  getLatestScoutJob: (client: DbClient, brandId: string) => Promise<LatestScoutJob | null>;
  // Fails a stuck job unless it changed since `staleBefore`; false = it moved on.
  failStuckJob: (client: DbClient, jobId: string, staleBefore: string) => Promise<boolean>;
};

export type DispatchSkipReason = "run_in_progress" | "already_started" | "invalid_timezone" | "stuck_job_not_cleared";

export type DispatchResult = {
  hour: string;
  active: number;
  due: number;
  triggered: ScoutTriggerItem[];
  skipped: { brandId: string; reason: DispatchSkipReason }[];
  // Queued / running jobs older than STUCK_JOB_AFTER_MS, marked failed ("stuck") before a new run.
  stuckJobIds: string[];
};

export type DispatchInput = {
  now: Date;
  client: DbClient;
  trigger: ScoutTrigger;
  db?: DispatchDb;
};

const DEFAULT_DB: DispatchDb = { listActiveSchedules, getLatestScoutJob, failStuckJob: failStuckScoutJob };

const isInProgress = (job: LatestScoutJob | null): job is LatestScoutJob =>
  job !== null && (job.status === "queued" || job.status === "running");

export const scoutRunKey = (brandId: string, hourIso: string): string => `${brandId}:${hourIso}`;

export const scoutJobIdForHour = (brandId: string, hourIso: string): string =>
  jobIdForRun(`scout:${scoutRunKey(brandId, hourIso)}`);

export const dispatchDueScouts = async ({ now, client, trigger, db = DEFAULT_DB }: DispatchInput): Promise<DispatchResult> => {
  const slot = utcHourStart(now);
  const hour = slot.toISOString();
  const schedules = await db.listActiveSchedules(client);

  const skipped: DispatchResult["skipped"] = [];
  const due = schedules.filter((schedule) => {
    const timeZone = schedule.timezone.trim() || DEFAULT_TIME_ZONE;
    if (!isValidTimeZone(timeZone)) {
      skipped.push({ brandId: schedule.brandId, reason: "invalid_timezone" });
      return false;
    }
    return isScheduleDue({ ...schedule, active: true }, slot);
  });

  const latest = await Promise.all(due.map((schedule) => db.getLatestScoutJob(client, schedule.brandId)));

  const staleBefore = new Date(now.getTime() - STUCK_JOB_AFTER_MS).toISOString();
  const triggered: ScoutTriggerItem[] = [];
  const stuckJobIds: string[] = [];
  // Sequential: a handful of brands, and a stuck job is rare.
  for (const [index, schedule] of due.entries()) {
    const job = latest[index] ?? null;
    const jobId = scoutJobIdForHour(schedule.brandId, hour);
    // This hour's own job exists: an earlier dispatch of this hour already started it.
    if (job?.id === jobId) {
      skipped.push({ brandId: schedule.brandId, reason: "already_started" });
      continue;
    }
    if (isInProgress(job)) {
      if (now.getTime() - Date.parse(job.updatedAt) < STUCK_JOB_AFTER_MS) {
        skipped.push({ brandId: schedule.brandId, reason: "run_in_progress" });
        continue;
      }
      let failed: boolean;
      try {
        failed = await db.failStuckJob(client, job.id, staleBefore);
      } catch {
        skipped.push({ brandId: schedule.brandId, reason: "stuck_job_not_cleared" });
        continue;
      }
      if (!failed) {
        skipped.push({ brandId: schedule.brandId, reason: "run_in_progress" });
        continue;
      }
      stuckJobIds.push(job.id);
    }
    triggered.push({ payload: { brandId: schedule.brandId, jobId }, idempotencyKey: scoutRunKey(schedule.brandId, hour) });
  }

  if (triggered.length > 0) await trigger(triggered);
  return { hour, active: schedules.length, due: due.length, triggered, skipped, stuckJobIds };
};
