import { AbortTaskRunError, idempotencyKeys, logger, schedules } from "@trigger.dev/sdk";
import { dispatchDueScouts } from "@/features/scout/dispatch-due-scouts";
import type { ScoutTriggerItem } from "@/features/scout/dispatch-due-scouts";
import { scoutRunTask } from "@/trigger/scout/scout-run";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

// Hourly Topic Scout dispatcher (spec 004). Orchestration only: due-checks and job ids live in
// src/features/scout/dispatch-due-scouts.ts. Runs at :00 UTC; each schedule's run hours are local to
// its time zone (src/features/scout/schedule-time.ts).
// Idempotency keys are created with `scope: "global"`: a plain string key inside a task is scoped to
// the dispatcher's own run id, so a second dispatcher run in the same hour would not dedupe.
const startRuns = async (items: ScoutTriggerItem[]): Promise<void> => {
  const batch = await Promise.all(
    items.map(async (item) => ({
      payload: item.payload,
      options: { idempotencyKey: await idempotencyKeys.create(item.idempotencyKey, { scope: "global" }) },
    })),
  );
  await scoutRunTask.batchTrigger(batch);
};

export const scoutDispatchTask = schedules.task({
  id: "scout-dispatch",
  cron: "0 * * * *",
  maxDuration: 60,
  run: async (payload) => {
    const client = createSupabaseServiceClient();
    if (!client) throw new AbortTaskRunError("Supabase service env is not set");

    const result = await dispatchDueScouts({ now: payload.timestamp, client, trigger: startRuns });
    logger.info("scout dispatch finished", {
      hour: result.hour,
      active: result.active,
      due: result.due,
      triggered: result.triggered.length,
      skipped: result.skipped,
      stuckJobIds: result.stuckJobIds,
    });
    return { hour: result.hour, due: result.due, triggered: result.triggered.length, skipped: result.skipped.length };
  },
});
