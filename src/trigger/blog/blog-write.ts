import { AbortTaskRunError, logger, schemaTask } from "@trigger.dev/sdk";
import { z } from "zod";
import { blogNoteSchema } from "@/features/blog/blog-prompt";
import { isNonRetryableBlogError } from "@/features/blog/blog-write-error";
import { writeBlogDraft } from "@/features/blog/write-blog-draft";
import { configureUsageSink } from "@/lib/usage/configure-usage-sink";

// One blog article for a draft (spec 007). Orchestration only: the flow lives in
// src/features/blog/write-blog-draft.ts (writeBlogDraft).
// - Payload: the draft and its current write job (both created by Blog draft / Regenerate), plus the
//   optional regenerate note. The trigger's idempotency key is the job id (global scope), so one job
//   id never starts two runs; inside the run, retries are safe because writeBlogDraft is idempotent
//   per job id (a finished draft only settles the job, coin functions are idempotent per job).
// - Retries: the project default (trigger.config.ts) for crashes and DB errors before the write
//   starts. Once it starts, any failure marks the draft failed (coins released) and aborts the run:
//   the owner retries with Regenerate.
// Logs carry ids, counts and coins only: no prompts, no article text, no note.
export const blogWritePayloadSchema = z.object({
  draftId: z.uuid(),
  jobId: z.uuid(),
  note: blogNoteSchema,
});

export const blogWriteTask = schemaTask({
  id: "blog-write",
  schema: blogWritePayloadSchema,
  // Two Sonnet calls (write + one repair) of up to 4 minutes each, plus SDK retries.
  maxDuration: 600,
  run: async (payload) => {
    const configured = configureUsageSink();
    if (!configured.client) throw new AbortTaskRunError("Supabase service env is not set");

    try {
      const result = await writeBlogDraft(payload, configured.client);
      logger.info("blog write finished", {
        draftId: result.draftId,
        jobId: result.jobId,
        resumed: result.resumed,
        repaired: result.repaired,
        intent: result.intent,
        wordCount: result.wordCount,
        coins: result.coins,
      });
      return { draftId: result.draftId, jobId: result.jobId, coins: result.coins };
    } catch (error) {
      if (isNonRetryableBlogError(error)) throw new AbortTaskRunError(`${error.code}: ${error.message}`);
      throw error;
    }
  },
});
