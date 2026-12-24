"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { getBlogDraftStatusAction } from "@/features/blog/actions";
import type { BlogDraftPollState } from "@/features/blog/blog-draft-state";
import { usePoll } from "@/lib/use-poll";

type DraftsListRefresherProps = {
  // Drafts on this page that are still being written (oldest last).
  generatingIds: readonly string[];
};

const POLL_INTERVAL_MS = 3_000;
const POLL_LIMIT_MS = 5 * 60_000;

// While a listed draft is being written, checks it every 3 s (up to 5 minutes) and refreshes the list
// once it's done; the refreshed list then picks the next one. Renders nothing: each card shows its state.
export const DraftsListRefresher = ({ generatingIds }: DraftsListRefresherProps) => {
  const router = useRouter();
  const firstId = generatingIds[0] ?? null;
  // A new object per draft id, so a refresh with the same draft keeps the running loop.
  const target = useMemo(() => (firstId ? { draftId: firstId } : null), [firstId]);

  usePoll<{ draftId: string }, BlogDraftPollState>({
    target,
    intervalMs: POLL_INTERVAL_MS,
    limitMs: POLL_LIMIT_MS,
    check: (current) => getBlogDraftStatusAction(current.draftId),
    onError: () => ({ status: "error", message: "" }),
    onResult: (result) => {
      if (result.status === "ok" && result.draftStatus === "generating") return false;
      router.refresh();
      return true;
    },
    onTimeout: () => undefined,
  });

  return null;
};
