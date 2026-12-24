import Link from "next/link";
import { DRAFT_TABS, draftsHref, draftTabLabel, tabCount } from "@/features/drafts/format";
import type { DraftTab } from "@/features/drafts/format";
import type { DraftCounts } from "@/lib/db/drafts";

type DraftsTabsProps = {
  active: DraftTab;
  brandId: string | null;
  counts: DraftCounts;
};

// To review / Approved / Published / Rejected as links (?tab=); the brand filter is kept, the page
// resets. Two by two on a phone, so all four fit without scrolling sideways.
export const DraftsTabs = ({ active, brandId, counts }: DraftsTabsProps) => (
  <nav aria-label="Draft status" className="w-full sm:w-auto">
    <ul className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 sm:flex">
      {DRAFT_TABS.map((tab) => (
        <li key={tab} className="min-w-0">
          <Link
            href={draftsHref({ tab, brandId })}
            aria-current={tab === active ? "page" : undefined}
            className="flex h-touch items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring aria-[current=page]:bg-background aria-[current=page]:text-foreground aria-[current=page]:shadow-sm dark:aria-[current=page]:bg-input/50"
          >
            {draftTabLabel(tab)}
            <span className="rounded-full bg-background/60 px-1.5 text-xs tabular-nums">
              <span className="sr-only">(</span>
              {tabCount(tab, counts)}
              <span className="sr-only">)</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  </nav>
);
