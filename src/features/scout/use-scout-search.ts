"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { getScoutRunAction, startScoutRunAction } from "@/features/scout/actions";
import { runToView, SEARCH_MESSAGES } from "@/features/scout/search-now-state";
import type { ScoutRunPollState, SearchNowView } from "@/features/scout/search-now-state";

const POLL_INTERVAL_MS = 2_000;
const POLL_LIMIT_MS = 2 * 60_000;
const CHECK_FAILED = "Couldn't check the search. Check the connection and try again.";

type PollTarget = { brandId: string; jobId: string };

export type ScoutSearch = {
  view: SearchNowView;
  busy: boolean;
  // Starts a search; `focus` steers this run only (validated on the server).
  start: (brandId: string, focus?: string) => void;
  // Back to idle (e.g. another brand picked); ignored while a search runs.
  reset: () => void;
};

// One scout search from the dashboard (Search now on the brand page, the Topics page panel). Inline
// runs (local dev) finish inside the action; Trigger.dev runs return `started` and are polled every
// 2 s for up to 2 minutes. The page is refreshed when a run ends.
export const useScoutSearch = (): ScoutSearch => {
  const router = useRouter();
  const [view, setView] = useState<SearchNowView>({ status: "idle" });
  const [poll, setPoll] = useState<PollTarget | null>(null);
  const [isPending, startTransition] = useTransition();

  const busy = isPending || poll !== null || view.status === "running";

  const start = (brandId: string, focus?: string) => {
    setView({ status: "running" });
    startTransition(async () => {
      try {
        const state = await startScoutRunAction(brandId, focus);
        switch (state.status) {
          case "started":
            setPoll({ brandId, jobId: state.jobId });
            return;
          case "finished":
            setView(runToView(state.run));
            router.refresh();
            return;
          case "error":
            setView({ status: "error", message: state.message });
            return;
          default: {
            const unreachable: never = state;
            return unreachable;
          }
        }
      } catch {
        setView({ status: "error", message: SEARCH_MESSAGES.failed });
      }
    });
  };

  const reset = useCallback(() => {
    setView((current) => (current.status === "running" ? current : { status: "idle" }));
  }, []);

  useEffect(() => {
    if (!poll) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + POLL_LIMIT_MS;

    const finish = (next: SearchNowView) => {
      setView(next);
      setPoll(null);
      router.refresh();
    };

    const tick = async () => {
      let result: ScoutRunPollState;
      try {
        result = await getScoutRunAction(poll.brandId, poll.jobId);
      } catch {
        result = { status: "error", message: CHECK_FAILED };
      }
      if (cancelled) return;
      if (result.status === "error") return finish({ status: "error", message: result.message });
      const next = runToView(result.run);
      if (next.status !== "running") return finish(next);
      if (Date.now() >= deadline) return finish({ status: "timeout" });
      timer = setTimeout(tick, POLL_INTERVAL_MS);
    };

    timer = setTimeout(tick, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [poll, router]);

  return { view, busy, start, reset };
};
