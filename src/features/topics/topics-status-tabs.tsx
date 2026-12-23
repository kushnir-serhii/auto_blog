import Link from "next/link";
import { tabLabel, TOPIC_TABS, topicsHref } from "@/features/topics/format";
import type { TopicTab } from "@/features/topics/format";
import type { InboxCounts } from "@/lib/db/topics-inbox";

type TopicsStatusTabsProps = {
  active: TopicTab;
  brandId: string | null;
  // null: counts unknown (not configured).
  counts: InboxCounts | null;
};

// New / Saved / Skipped as links (the tab lives in ?status=); the brand filter is kept, the page resets.
export const TopicsStatusTabs = ({ active, brandId, counts }: TopicsStatusTabsProps) => (
  <nav aria-label="Topic status" className="w-full sm:w-auto">
    <ul className="flex gap-1 rounded-xl bg-muted p-1">
      {TOPIC_TABS.map((tab) => {
        const current = tab === active;
        return (
          <li key={tab} className="flex-1 sm:flex-none">
            <Link
              href={topicsHref({ status: tab, brandId })}
              aria-current={current ? "page" : undefined}
              className="flex h-touch items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring aria-[current=page]:bg-background aria-[current=page]:text-foreground aria-[current=page]:shadow-sm dark:aria-[current=page]:bg-input/50"
            >
              {tabLabel(tab)}
              {counts ? (
                <span className="rounded-full bg-background/60 px-1.5 text-xs tabular-nums">
                  <span className="sr-only">(</span>
                  {counts[tab]}
                  <span className="sr-only">)</span>
                </span>
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  </nav>
);
