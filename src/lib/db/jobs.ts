import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/lib/supabase/database.types";

// Jobs data access for Trigger.dev tasks. `client` is the service-role client
// (`@/lib/supabase/service`): signed-in users can read jobs but never write them.

type DbClient = SupabaseClient<Database>;
type JobRow = Database["public"]["Tables"]["jobs"]["Row"];

// Mirrors the `jobs.kind` / `jobs.status` check constraints.
export const JOB_KINDS = ["scout", "research", "write", "image", "video", "publish", "example"] as const;
export const JOB_STATUSES = ["queued", "running", "succeeded", "failed", "cancelled"] as const;

export type JobKind = (typeof JOB_KINDS)[number];
export type JobStatus = (typeof JOB_STATUSES)[number];
export type Job = Pick<JobRow, "id" | "owner_id" | "brand_id" | "kind" | "ref_id" | "status" | "est_coins">;

const JOB_COLUMNS = "id, owner_id, brand_id, kind, ref_id, status, est_coins";
// Long provider errors are cut so a job row never carries a whole response body.
const MAX_ERROR_LENGTH = 1_000;

const createJobSchema = z.object({
  // Optional fixed id (e.g. derived from a Trigger.dev run id) so a retried task reuses its job.
  id: z.uuid().optional(),
  ownerId: z.uuid(),
  brandId: z.uuid().nullish(),
  kind: z.enum(JOB_KINDS),
  refId: z.uuid().nullish(),
  estCoins: z.number().int().min(0).nullish(),
});

export type CreateJobInput = z.input<typeof createJobSchema>;

const setStatusSchema = z.object({
  jobId: z.uuid(),
  status: z.enum(JOB_STATUSES),
  error: z.string().nullish(),
});

export class JobWriteError extends Error {
  readonly code: string | null;

  constructor(step: string, message: string, code: string | null = null) {
    super(`${step} failed: ${message}`);
    this.name = "JobWriteError";
    this.code = code;
  }
}

// Partial unique index (006): at most one queued / running scout job per brand.
export const ACTIVE_SCOUT_JOB_INDEX = "jobs_one_active_scout_per_brand";
const UNIQUE_VIOLATION = "23505";

// True for the error createJob throws when the brand already has a queued / running scout job.
export const isActiveScoutConflict = (error: unknown): boolean =>
  error instanceof JobWriteError && error.code === UNIQUE_VIOLATION && error.message.includes(ACTIVE_SCOUT_JOB_INDEX);

// Creates a `queued` job. With a fixed `id` it is idempotent: an existing job with that id and the
// same owner is returned as it is (a different owner throws).
export const createJob = async (client: DbClient, input: CreateJobInput): Promise<Job> => {
  const valid = createJobSchema.parse(input);
  const row = {
    ...(valid.id ? { id: valid.id } : {}),
    owner_id: valid.ownerId,
    brand_id: valid.brandId ?? null,
    kind: valid.kind,
    ref_id: valid.refId ?? null,
    est_coins: valid.estCoins ?? null,
  };

  if (!valid.id) {
    const { data, error } = await client.from("jobs").insert(row).select(JOB_COLUMNS).single();
    if (error) throw new JobWriteError("createJob", error.message, error.code);
    return data;
  }

  const upserted = await client.from("jobs").upsert(row, { onConflict: "id", ignoreDuplicates: true });
  if (upserted.error) throw new JobWriteError("createJob", upserted.error.message, upserted.error.code);

  const { data, error } = await client.from("jobs").select(JOB_COLUMNS).eq("id", valid.id).single();
  if (error) throw new JobWriteError("createJob", error.message, error.code);
  if (data.owner_id !== valid.ownerId) throw new JobWriteError("createJob", "job id belongs to another owner");
  return data;
};

// Sets the status (and error text, cleared when not given). Throws when the job doesn't exist.
export const setJobStatus = async (
  client: DbClient,
  jobId: string,
  status: JobStatus,
  error?: string | null,
): Promise<void> => {
  const valid = setStatusSchema.parse({ jobId, status, error });
  const { data, error: dbError } = await client
    .from("jobs")
    .update({ status: valid.status, error: valid.error ? valid.error.slice(0, MAX_ERROR_LENGTH) : null })
    .eq("id", valid.jobId)
    .select("id");
  if (dbError) throw new JobWriteError("setJobStatus", dbError.message, dbError.code);
  if (data.length === 0) throw new JobWriteError("setJobStatus", `job ${valid.jobId} not found`);
};

// Stable job id for a Trigger.dev run (name-based UUID, v5 layout over SHA-1), so every attempt of
// one run writes to the same jobs row: the task's idempotency key is the job id.
export const jobIdForRun = (runId: string): string => {
  const bytes = createHash("sha1").update(`auto-blog:job:${runId}`).digest().subarray(0, 16);
  // Indices 6 and 8 exist: SHA-1 gives 20 bytes, sliced to 16.
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

// Coins of every usage event logged for the job (all attempts): what a resumed attempt charges.
export const getJobUsageCoins = async (client: DbClient, jobId: string): Promise<number> => {
  const id = z.uuid().parse(jobId);
  const { data, error } = await client.from("usage_events").select("coins").eq("job_id", id);
  if (error) throw new JobWriteError("getJobUsageCoins", error.message, error.code);
  return data.reduce((sum, row) => sum + row.coins, 0);
};
