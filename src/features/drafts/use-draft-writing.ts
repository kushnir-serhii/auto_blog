"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { getBlogDraftStatusAction, regenerateBlogDraftAction } from "@/features/blog/actions";
import type { BlogDraftPollState, StartBlogDraftState } from "@/features/blog/blog-draft-state";
import { DRAFT_PAGE_MESSAGES, pollOutcome, regenerateOutcome, safeRegenerateError } from "@/features/drafts/draft-workspace-state";
import type { DraftNoticeDraft } from "@/features/drafts/draft-workspace-state";
import { usePoll } from "@/lib/use-poll";

// Same cadence as the topic card's Blog draft: real Sonnet runs take ~2–4 minutes.
const POLL_INTERVAL_MS = 3_000;
const POLL_LIMIT_MS = 5 * 60_000;

type PollTarget = { draftId: string };

export type DraftWriting = {
  // A regenerate is running (inline action in flight, or a Trigger.dev run being polled).
  writing: boolean;
  // Polling stopped after 5 minutes while the draft was still generating.
  timedOut: boolean;
  regenerate: (note?: string) => void;
  checkAgain: () => void;
};

type UseDraftWritingInput = {
  draftId: string;
  // Server status is generating (e.g. a reload during a Trigger.dev run): poll from the first render.
  generating: boolean;
  onNotice: (notice: DraftNoticeDraft) => void;
};

// Regenerate + "Writing…" polling on the draft page (reuses usePoll, like the topic card).
export const useDraftWriting = ({ draftId, generating, onNotice }: UseDraftWritingInput): DraftWriting => {
  const router = useRouter();
  const [poll, setPoll] = useState<PollTarget | null>(() => (generating ? { draftId } : null));
  const [timedOut, setTimedOut] = useState(false);
  const [isPending, startTransition] = useTransition();

  const regenerate = (note?: string) => {
    setTimedOut(false);
    startTransition(async () => {
      let state: StartBlogDraftState;
      try {
        state = await regenerateBlogDraftAction(draftId, note);
      } catch {
        state = safeRegenerateError;
      }
      const outcome = regenerateOutcome(state);
      if (outcome.type === "poll") setPoll({ draftId: outcome.draftId });
      if (outcome.type === "notice") onNotice(outcome.notice);
    });
  };

  const checkAgain = () => {
    setTimedOut(false);
    setPoll({ draftId });
  };

  usePoll<PollTarget, BlogDraftPollState>({
    target: poll,
    intervalMs: POLL_INTERVAL_MS,
    limitMs: POLL_LIMIT_MS,
    check: (target) => getBlogDraftStatusAction(target.draftId),
    onError: () => ({ status: "error", message: DRAFT_PAGE_MESSAGES.checkFailed }),
    onResult: (result) => {
      const outcome = pollOutcome(result);
      if (!outcome) return false;
      setPoll(null);
      if (outcome.notice) onNotice(outcome.notice);
      if (result.status === "error") setTimedOut(true);
      else router.refresh();
      return true;
    },
    onTimeout: () => {
      setPoll(null);
      setTimedOut(true);
    },
  });

  return { writing: isPending || poll !== null, timedOut, regenerate, checkAgain };
};
