import "server-only";
import { idempotencyKeys, tasks } from "@trigger.dev/sdk";
import type { BlogWritePayload } from "@/features/blog/start-blog-draft";
import type { blogWriteTask } from "@/trigger/blog/blog-write";

// Queues `blog-write` for Blog draft / Regenerate. The SDK reads TRIGGER_SECRET_KEY from the env. The
// key is the job id, global-scoped: one job id never starts two runs, even from a retried request.
export const triggerBlogWrite = async (payload: BlogWritePayload): Promise<void> => {
  const idempotencyKey = await idempotencyKeys.create(payload.jobId, { scope: "global" });
  await tasks.trigger<typeof blogWriteTask>("blog-write", payload, { idempotencyKey });
};
