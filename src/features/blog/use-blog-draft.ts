"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { getBlogDraftStatusAction, regenerateBlogDraftAction, startBlogDraftAction } from "@/features/blog/actions";
import { BLOG_MESSAGES } from "@/features/blog/blog-draft-state";
import type { BlogDraftPollState, StartBlogDraftState } from "@/features/blog/blog-draft-state";
import {
  initialBlogView,
  isBlogBusy,
  pollToBlogView,
  startToBlogView,
  TOPIC_BLOG_MESSAGES,
} from "@/features/blog/topic-blog-state";
import type { TopicBlogView, TopicLiveDraftView } from "@/features/blog/topic-blog-state";
import { usePoll } from "@/lib/use-poll";

// Real Sonnet runs on Trigger.dev take ~2–4 minutes.
const POLL_INTERVAL_MS = 3_000;
const POLL_LIMIT_MS = 5 * 60_000;

// Poll target: an object, so "check again" on the same draft restarts the loop.
type PollTarget = { draftId: string };

export type BlogDraftControl = {
  view: TopicBlogView;
  busy: boolean;
  start: () => void;
  // Failed → regenerate that draft; a failed check → check again; otherwise start again.
  retry: () => void;
};

type UseBlogDraftInput = {
  topicId: string;
  live: TopicLiveDraftView | null;
  // The draft is ready; the topic is `used` now and leaves the list on refresh.
  onReady: (draftId: string) => void;
};

const safely = async (run: () => Promise<StartBlogDraftState>): Promise<StartBlogDraftState> => {
  try {
    return await run();
  } catch {
    return { status: "error", message: BLOG_MESSAGES.failed };
  }
};

// Blog draft on one topic card (007 slice 3). Inline runs (local dev) finish inside the action;
// Trigger.dev runs return `started` and are polled every 3 s for up to 5 minutes. A topic whose draft
// is still generating (server data) is polled from the first render.
export const useBlogDraft = ({ topicId, live, onReady }: UseBlogDraftInput): BlogDraftControl => {
  const router = useRouter();
  const [view, setView] = useState<TopicBlogView>(() => initialBlogView(live));
  const [poll, setPoll] = useState<PollTarget | null>(() =>
    live?.status === "generating" ? { draftId: live.draftId } : null,
  );
  const [isPending, startTransition] = useTransition();

  const settle = (next: TopicBlogView) => {
    setView(next);
    if (next.status === "writing" && next.draftId) setPoll({ draftId: next.draftId });
    if (next.status === "ready") onReady(next.draftId);
  };

  const run = (action: () => Promise<StartBlogDraftState>) => {
    setView({ status: "writing", draftId: null });
    startTransition(async () => settle(startToBlogView(await safely(action))));
  };

  const start = () => run(() => startBlogDraftAction(topicId));

  const retry = () => {
    if (view.status === "failed") {
      const { draftId } = view;
      return run(() => regenerateBlogDraftAction(draftId));
    }
    if (view.status === "error" && view.draftId) {
      setView({ status: "writing", draftId: view.draftId });
      return setPoll({ draftId: view.draftId });
    }
    start();
  };

  const finish = (next: TopicBlogView) => {
    setPoll(null);
    setView(next);
    if (next.status === "ready") onReady(next.draftId);
    // Failed: the topic is back in its list; ready: it's `used` and leaves the list.
    router.refresh();
  };

  usePoll<PollTarget, BlogDraftPollState>({
    target: poll,
    intervalMs: POLL_INTERVAL_MS,
    limitMs: POLL_LIMIT_MS,
    check: (target) => getBlogDraftStatusAction(target.draftId),
    onError: () => ({ status: "error", message: TOPIC_BLOG_MESSAGES.checkFailed }),
    onResult: (result, target) => {
      const next = pollToBlogView(result, target.draftId);
      if (!next) return false;
      finish(next);
      return true;
    },
    onTimeout: (target) => {
      setPoll(null);
      setView({ status: "timeout", draftId: target.draftId });
    },
  });

  return { view, busy: isPending || poll !== null || isBlogBusy(view), start, retry };
};
