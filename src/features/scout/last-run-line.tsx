import { formatLastRun } from "@/features/scout/search-now-state";
import type { ScoutRunPollState } from "@/features/scout/search-now-state";

type LastRunLineProps = {
  // getLastScoutRun as loaded with the page (refreshed after a finished search).
  lastRun: ScoutRunPollState;
};

// "Last run Dec 23, 09:00 UTC · 4 topics · $0.0003 · Voyage dropped 7 of 38". Long values wrap.
export const LastRunLine = ({ lastRun }: LastRunLineProps) => (
  <p className="text-sm tabular-nums wrap-anywhere text-muted-foreground">
    {lastRun.status === "ok" ? formatLastRun(lastRun.run) : lastRun.message}
  </p>
);
