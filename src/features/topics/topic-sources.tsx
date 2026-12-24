"use client";

import { useId, useState } from "react";
import { ExternalLinkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { moreSourcesLabel, sourceView, VISIBLE_SOURCES } from "@/features/topics/format";
import type { TopicSource } from "@/lib/db/topics-inbox";

type TopicSourcesProps = {
  sources: readonly TopicSource[];
};

// Up to three source links; "+N more" shows the rest. Long titles and hosts truncate on one line.
export const TopicSources = ({ sources }: TopicSourcesProps) => {
  const listId = useId();
  const [expanded, setExpanded] = useState(false);

  if (sources.length === 0) return <p className="text-xs text-muted-foreground">No sources saved.</p>;

  const hidden = sources.length - VISIBLE_SOURCES;
  const shown = expanded ? sources : sources.slice(0, VISIBLE_SOURCES);

  return (
    <div className="flex flex-col items-start">
      <ul id={listId} aria-label="Sources" className="flex w-full min-w-0 flex-col">
        {shown.map((source, index) => {
          const view = sourceView(source);
          return (
            <li key={`${source.url}-${index}`} className="min-w-0">
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="-mx-2 flex min-h-touch min-w-0 items-center gap-2 rounded-md px-2 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
              >
                <ExternalLinkIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="max-w-2/5 shrink-0 truncate font-medium text-primary">{view.label}</span>
                <span className="min-w-0 truncate text-muted-foreground">{view.title}</span>
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          );
        })}
      </ul>
      {hidden > 0 ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-3 text-muted-foreground tabular-nums"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Show fewer" : moreSourcesLabel(hidden)}
        </Button>
      ) : null}
    </div>
  );
};
