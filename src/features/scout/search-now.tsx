"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getScoutRunAction, startScoutRunAction } from "@/features/scout/actions";
import { LastRunLine } from "@/features/scout/last-run-line";
import { SearchNowStatus } from "@/features/scout/search-now-status";
import { runToView, SEARCH_MESSAGES } from "@/features/scout/search-now-state";
import type { ScoutRunPollState, SearchNowView } from "@/features/scout/search-now-state";

type SearchNowProps = {
  brandId: string;
  // Sources in the saved schedule (not the unsaved form).
  sourceCount: number;
  lastRun: ScoutRunPollState;
};

const POLL_INTERVAL_MS = 2_000;
const POLL_LIMIT_MS = 2 * 60_000;
const CHECK_FAILED = "Couldn't check the search. Check the connection and try again.";

// Search now + status line + last run (spec 004 slice 7). Inline runs (local dev) finish inside the
// action; Trigger.dev runs return `started` and are polled every 2 s for up to 2 minutes.
export const SearchNow = ({ brandId, sourceCount, lastRun }: SearchNowProps) => {
  const router = useRouter();
  const hintId = useId();
  const [view, setView] = useState<SearchNowView>({ status: "idle" });
  const [pollJobId, setPollJobId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const noSources = sourceCount === 0;
  const busy = isPending || pollJobId !== null || view.status === "running";

  const start = () => {
    setView({ status: "running" });
    startTransition(async () => {
      try {
        const state = await startScoutRunAction(brandId);
        switch (state.status) {
          case "started":
            setPollJobId(state.jobId);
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

  useEffect(() => {
    if (!pollJobId) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + POLL_LIMIT_MS;

    const finish = (next: SearchNowView) => {
      setView(next);
      setPollJobId(null);
      router.refresh();
    };

    const tick = async () => {
      let result: ScoutRunPollState;
      try {
        result = await getScoutRunAction(brandId, pollJobId);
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
  }, [pollJobId, brandId, router]);

  return (
    <div className="flex flex-col gap-3 border-b border-border pb-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <Button
          type="button"
          onClick={start}
          disabled={busy || noSources}
          aria-describedby={noSources ? hintId : undefined}
          className="w-full sm:w-auto"
        >
          {busy ? <Loader2Icon aria-hidden className="animate-spin" /> : <SearchIcon aria-hidden />}
          Search now
        </Button>
        {noSources ? (
          <p id={hintId} className="text-sm text-muted-foreground">
            Add a source below to search.
          </p>
        ) : null}
      </div>
      <SearchNowStatus view={view} onRetry={start} />
      <LastRunLine lastRun={lastRun} />
    </div>
  );
};
