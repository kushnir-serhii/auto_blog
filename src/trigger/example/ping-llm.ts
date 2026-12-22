import { schemaTask } from "@trigger.dev/sdk";
import { jobIdForRun } from "@/lib/db/jobs";
import { pingJobInputSchema, runPingJob } from "@/lib/llm/ping";

// Thin orchestration only; the flow lives in src/lib/llm/ping.ts (runPingJob).
// The job id is derived from the run id, so retried attempts update the same jobs row
// (idempotency key = job id). Each attempt's LLM call is still logged: it is real cost.
export const pingLlmTask = schemaTask({
  id: "example-ping-llm",
  schema: pingJobInputSchema.pick({ ownerId: true, topic: true }),
  maxDuration: 60,
  run: async (payload, { ctx }) => runPingJob({ ...payload, jobId: jobIdForRun(ctx.run.id) }),
});
