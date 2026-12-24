"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { TOPIC_TABS, TOPICS_PATH } from "@/features/topics/format";
import type { TopicTab } from "@/features/topics/format";
import { setTopicStatus, TOPIC_MESSAGES } from "@/lib/db/topics-inbox";
import type { InboxTopic } from "@/lib/db/topics-inbox";

// Save / Skip / Undo / Restore on the Topics page (006 slice 2).

export type TopicStatusActionState = { status: "ok"; topic: InboxTopic } | { status: "error"; message: string };

const NOT_CONFIGURED = "Topics can't be changed: Supabase isn't configured.";
const NOT_FOUND = "This topic doesn't exist anymore. Refresh the page.";

const inputSchema = z.object({ topicId: z.uuid(), status: z.enum(TOPIC_TABS) });

export const setTopicStatusAction = async (topicId: string, status: TopicTab): Promise<TopicStatusActionState> => {
  const input = inputSchema.safeParse({ topicId, status });
  if (!input.success) return { status: "error", message: TOPIC_MESSAGES.updateFailed };

  const result = await setTopicStatus(input.data.topicId, input.data.status);
  switch (result.status) {
    case "ok":
      revalidatePath(TOPICS_PATH);
      return { status: "ok", topic: result.topic };
    case "not_configured":
      return { status: "error", message: NOT_CONFIGURED };
    case "not_found":
      return { status: "error", message: NOT_FOUND };
    case "error":
      return { status: "error", message: result.message };
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
};
