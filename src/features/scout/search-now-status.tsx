import Link from "next/link";
import { CircleAlertIcon, CircleCheckIcon, Loader2Icon, RotateCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatFound, SEARCH_MESSAGES } from "@/features/scout/search-now-state";
import type { SearchNowView } from "@/features/scout/search-now-state";

export type FoundLink = { href: string; label: string };

type SearchNowStatusProps = {
  view: SearchNowView;
  onRetry: () => void;
  // Link next to "Found N new topics"; null = none (the new topics are already on screen).
  foundLink?: FoundLink | null;
};

const OPEN_TOPICS: FoundLink = { href: "/topics", label: "Open Topics" };

// Status line under Search now. Both live regions stay mounted so screen readers announce changes.
export const SearchNowStatus = ({ view, onRetry, foundLink = OPEN_TOPICS }: SearchNowStatusProps) => (
  <>
    <div role="alert" className="empty:hidden">
      {view.status === "error" ? (
        <div className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between dark:bg-destructive/10">
          <p className="flex min-w-0 items-start gap-2">
            <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
            <span className="min-w-0 wrap-anywhere">{view.message}</span>
          </p>
          <Button type="button" variant="outline" size="sm" className="self-start sm:self-auto" onClick={onRetry}>
            <RotateCwIcon aria-hidden />
            Retry
          </Button>
        </div>
      ) : null}
    </div>
    <div role="status" aria-live="polite" className="empty:hidden">
      {view.status === "running" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2Icon aria-hidden className="size-4 shrink-0 animate-spin" />
          <span>Searching…</span>
        </p>
      ) : null}
      {view.status === "found" ? (
        <p className="flex flex-wrap items-center gap-x-2 text-sm">
          <CircleCheckIcon aria-hidden className="size-4 shrink-0 text-accent-foreground" />
          <span className="tabular-nums">{formatFound(view.count)}</span>
          {foundLink ? (
            <Link
              href={foundLink.href}
              className="inline-flex min-h-touch items-center font-medium text-primary underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-none"
            >
              {foundLink.label}
            </Link>
          ) : null}
        </p>
      ) : null}
      {view.status === "none" ? <p className="text-sm text-muted-foreground">No new topics this time.</p> : null}
      {view.status === "timeout" ? <p className="text-sm text-muted-foreground">{SEARCH_MESSAGES.stillRunning}</p> : null}
    </div>
  </>
);
