import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { BRAND_LANGUAGES, readStoredSources } from "@/features/brands/schemas";
import type { BrandLanguage, Sources } from "@/features/brands/schemas";
import { readScoutRunStats, scoutRunStatsSchema } from "@/features/scout/run-stats";
import type { ScoutRunStats, ScoutRunStatsInput } from "@/features/scout/run-stats";
import { DEDUPE_STRATEGY_IDS } from "@/features/scout/strategies";
import type { DedupeStrategyId } from "@/features/scout/strategies";
import { JOB_STATUSES } from "@/lib/db/jobs";
import type { JobStatus } from "@/lib/db/jobs";
import type { Database } from "@/lib/supabase/database.types";

// Topic Scout data access, task side (004): the brand a run works on, the active schedules for the
// dispatcher and the run stats on the job. `client` is the service-role client
// (`@/lib/supabase/service`). Lint-blocked in app code (eslint.config.mjs); the brand page reads
// the last run through `@/lib/db/scout` (cookie client, RLS).

type DbClient = SupabaseClient<Database>;

export class ScoutDbError extends Error {
  readonly code: string | null;

  constructor(step: string, message: string, code: string | null = null) {
    super(`${step} failed: ${message}`);
    this.name = "ScoutDbError";
    this.code = code;
  }
}

export type ScoutSchedule = {
  cron: string;
  active: boolean;
  // null = take the hour from `cron` (schedules saved before 004).
  runHour: number | null;
  // IANA time zone name.
  timezone: string;
  dedupe: DedupeStrategyId;
  sources: Sources;
};

export type ScoutBrand = {
  id: string;
  ownerId: string;
  name: string;
  nichePrompt: string;
  voicePrompt: string | null;
  // Stored order kept (the first one is the topics' language); unknown codes dropped.
  languages: BrandLanguage[];
  // null for a brand without a schedule row (seeded before 003).
  schedule: ScoutSchedule | null;
};

export type ActiveSchedule = {
  brandId: string;
  ownerId: string;
  cron: string;
  runHour: number | null;
  timezone: string;
  dedupe: DedupeStrategyId;
};

const dedupeSchema = z.enum(DEDUPE_STRATEGY_IDS);
const languageSchema = z.enum(BRAND_LANGUAGES);

const toLanguages = (values: readonly string[]): BrandLanguage[] =>
  values.flatMap((value) => {
    const parsed = languageSchema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });

const SCHEDULE_COLUMNS = "cron, active, run_hour, timezone, dedupe, sources";

export const getScoutBrand = async (client: DbClient, brandId: string): Promise<ScoutBrand | null> => {
  const id = z.uuid().parse(brandId);
  const { data, error } = await client
    .from("brands")
    .select(`id, owner_id, name, niche_prompt, voice_prompt, languages, scout_schedules(${SCHEDULE_COLUMNS})`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new ScoutDbError("getScoutBrand", error.message, error.code);
  if (!data) return null;

  const schedule = data.scout_schedules;
  return {
    id: data.id,
    ownerId: data.owner_id,
    name: data.name,
    nichePrompt: data.niche_prompt,
    voicePrompt: data.voice_prompt,
    languages: toLanguages(data.languages),
    schedule: schedule
      ? {
          cron: schedule.cron,
          active: schedule.active,
          runHour: schedule.run_hour,
          timezone: schedule.timezone,
          dedupe: dedupeSchema.parse(schedule.dedupe),
          sources: readStoredSources(schedule.sources),
        }
      : null,
  };
};

// Every active schedule with its brand's owner, oldest brand first. MVP volumes stay far below the
// API's 1000-row cap; page through it when that changes.
export const listActiveSchedules = async (client: DbClient): Promise<ActiveSchedule[]> => {
  const { data, error } = await client
    .from("scout_schedules")
    .select("brand_id, cron, run_hour, timezone, dedupe, brands!inner(owner_id)")
    .eq("active", true)
    .order("created_at", { ascending: true })
    .order("brand_id", { ascending: true });
  if (error) throw new ScoutDbError("listActiveSchedules", error.message, error.code);
  return data.map((row) => ({
    brandId: row.brand_id,
    ownerId: row.brands.owner_id,
    cron: row.cron,
    runHour: row.run_hour,
    timezone: row.timezone,
    dedupe: dedupeSchema.parse(row.dedupe),
  }));
};

// Stores the run stats on the job (strict: invalid stats throw before the write).
export const setJobResult = async (client: DbClient, jobId: string, result: ScoutRunStatsInput): Promise<void> => {
  const id = z.uuid().parse(jobId);
  const stats = scoutRunStatsSchema.parse(result);
  const { data, error } = await client.from("jobs").update({ result: stats }).eq("id", id).select("id");
  if (error) throw new ScoutDbError("setJobResult", error.message, error.code);
  if (data.length === 0) throw new ScoutDbError("setJobResult", `job ${id} not found`);
};

// The run stats stored on the job; null when none were written yet (or they don't match the schema).
export const getJobResult = async (client: DbClient, jobId: string): Promise<ScoutRunStats | null> => {
  const id = z.uuid().parse(jobId);
  const { data, error } = await client.from("jobs").select("result").eq("id", id).maybeSingle();
  if (error) throw new ScoutDbError("getJobResult", error.message, error.code);
  return data ? readScoutRunStats(data.result) : null;
};

export type LatestScoutJob = {
  id: string;
  status: JobStatus;
  createdAt: string;
  // Last status change (jobs_set_updated_at trigger).
  updatedAt: string;
};

const jobStatusSchema = z.enum(JOB_STATUSES);

// The brand's newest scout job (any owner: service client), or null. Used by the dispatcher to skip a
// brand whose last run is still queued / running.
export const getLatestScoutJob = async (client: DbClient, brandId: string): Promise<LatestScoutJob | null> => {
  const id = z.uuid().parse(brandId);
  const { data, error } = await client
    .from("jobs")
    .select("id, status, created_at, updated_at")
    .eq("brand_id", id)
    .eq("kind", "scout")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new ScoutDbError("getLatestScoutJob", error.message, error.code);
  if (!data) return null;
  return {
    id: data.id,
    status: jobStatusSchema.parse(data.status),
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
};

// Error text a stuck job gets when it is replaced by a new run.
export const STUCK_JOB_ERROR = "stuck";

// Marks a scout job that looks stuck as failed ("stuck"), but only while it is still queued /
// running and hasn't changed since `staleBefore` (ISO time): a job that moved on in the meantime is
// left alone. Returns whether the job was failed.
export const failStuckScoutJob = async (client: DbClient, jobId: string, staleBefore: string): Promise<boolean> => {
  const id = z.uuid().parse(jobId);
  const before = z.iso.datetime({ offset: true }).parse(staleBefore);
  const { data, error } = await client
    .from("jobs")
    .update({ status: "failed", error: STUCK_JOB_ERROR })
    .eq("id", id)
    .eq("kind", "scout")
    .in("status", ["queued", "running"])
    .lt("updated_at", before)
    .select("id");
  if (error) throw new ScoutDbError("failStuckScoutJob", error.message, error.code);
  return data.length > 0;
};
