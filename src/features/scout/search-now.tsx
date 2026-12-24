"use client";

import { useId } from "react";
import { Loader2Icon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LastRunLine } from "@/features/scout/last-run-line";
import { SearchNowStatus } from "@/features/scout/search-now-status";
import type { ScoutRunPollState } from "@/features/scout/search-now-state";
import { useScoutSearch } from "@/features/scout/use-scout-search";

type SearchNowProps = {
  brandId: string;
  // Sources in the saved schedule (not the unsaved form).
  sourceCount: number;
  lastRun: ScoutRunPollState;
};

// Search now + status line + last run (spec 004 slice 7). Runs without a focus; the start / poll flow
// lives in useScoutSearch (shared with the Topics page panel, 006).
export const SearchNow = ({ brandId, sourceCount, lastRun }: SearchNowProps) => {
  const hintId = useId();
  const { view, busy, start } = useScoutSearch();
  const noSources = sourceCount === 0;
  const run = () => start(brandId);

  return (
    <div className="flex flex-col gap-3 border-b border-border pb-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <Button
          type="button"
          onClick={run}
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
      <SearchNowStatus view={view} onRetry={run} />
      <LastRunLine lastRun={lastRun} />
    </div>
  );
};
