import "server-only";
import { idempotencyKeys, tasks } from "@trigger.dev/sdk";
import type { ScoutRunPayload } from "@/features/scout/start-scout-run";
import type { scoutRunTask } from "@/trigger/scout/scout-run";

// Queues `scout-run` for Search now. The SDK reads TRIGGER_SECRET_KEY from the env. The key is
// global-scoped (spec 004): one job id never starts two runs, even from a retried request.
export const triggerScoutRun = async (payload: ScoutRunPayload): Promise<void> => {
  const idempotencyKey = await idempotencyKeys.create(payload.jobId, { scope: "global" });
  await tasks.trigger<typeof scoutRunTask>("scout-run", payload, { idempotencyKey });
};
