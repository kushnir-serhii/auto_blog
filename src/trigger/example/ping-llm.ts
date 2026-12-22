import { schemaTask } from "@trigger.dev/sdk";
import { z } from "zod";
import { pingLlm } from "@/lib/llm/ping";

// Thin orchestration only; logic lives in src/lib/llm/ping.ts.
// Callers trigger with `idempotencyKey: jobId` so a retried trigger does not run twice.
export const pingLlmTask = schemaTask({
  id: "example-ping-llm",
  schema: z.object({
    jobId: z.string().min(1),
    topic: z.string().min(1).max(200),
  }),
  maxDuration: 60,
  run: async (payload) => pingLlm(payload),
});
