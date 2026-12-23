import { AbortTaskRunError, logger, schemaTask } from "@trigger.dev/sdk";
import { z } from "zod";
import { focusSchema } from "@/features/scout/focus";
import { runScoutJob } from "@/features/scout/run-scout-job";
import { isNonRetryableScoutError } from "@/features/scout/scout-run-error";
import { jobIdForRun } from "@/lib/db/jobs";
import { configureUsageSink } from "@/lib/usage/configure-usage-sink";

// One Topic Scout run for a brand (spec 004). Orchestration only: the flow lives in
// src/features/scout/run-scout-job.ts (runScoutJob).
// - Job id: `payload.jobId` when Search now / the dispatcher created one, else derived from the run id,
//   so every retried attempt works on the same jobs row.
// - Triggering code passes a fixed job id with a matching idempotency key (the dispatcher:
//   `<brandId>:<UTC hour>`, global scope; Search now: the job id), so one job id never starts two runs; inside the run, retries are safe because runScoutJob is idempotent per job id.
// - Retries: the project default (trigger.config.ts). Failures a retry can't fix (brand not found, no
//   sources, insufficient coins) abort the run instead.
// - Focus (006): Search now may pass the owner's focus (≤ 300 chars, blank = none); it is part of the
//   payload, so every retry runs with the same focus. The dispatcher never sets it.
// Logs carry step timings and counts only: no prompts, no secrets, no focus text.
export const scoutRunPayloadSchema = z.object({
  brandId: z.uuid(),
  jobId: z.uuid().optional(),
  focus: focusSchema,
});

export const scoutRunTask = schemaTask({
  id: "scout-run",
  schema: scoutRunPayloadSchema,
  maxDuration: 60,
  run: async (payload, { ctx }) => {
    const configured = configureUsageSink();
    if (!configured.client) throw new AbortTaskRunError("Supabase service env is not set");
    const jobId = payload.jobId ?? jobIdForRun(ctx.run.id);

    try {
      const result = await runScoutJob({ brandId: payload.brandId, jobId, focus: payload.focus }, configured.client, {
        onStep: (step, ms) => logger.info("scout step", { jobId, step, ms }),
      });
      logger.info("scout run finished", {
        jobId,
        resumed: result.resumed,
        focused: result.stats.focus !== undefined,
        strategy: result.stats.strategy,
        fetched: result.stats.fetched,
        scored: result.stats.scored,
        saved: result.stats.saved,
        failedSources: result.stats.failedSources.length,
        ms: result.stats.ms,
        coins: result.coins,
      });
      return { jobId, topicIds: result.topicIds, saved: result.stats.saved, coins: result.coins };
    } catch (error) {
      if (isNonRetryableScoutError(error)) throw new AbortTaskRunError(`${error.code}: ${error.message}`);
      throw error;
    }
  },
});
