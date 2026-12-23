import Link from "next/link";
import { BookmarkIcon, InboxIcon, SearchIcon, XIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { topicsHref } from "@/features/topics/format";
import type { TopicTab } from "@/features/topics/format";

type TopicsEmptyProps = {
  tab: TopicTab;
  // The filtered brand; null = all brands.
  brand: { id: string; name: string } | null;
  // Where Search now lives (the brand page until slice 4 adds search to this page).
  searchHref: string;
};

const COPY: Record<TopicTab, { icon: LucideIcon; title: string; description: string }> = {
  new: {
    icon: InboxIcon,
    title: "No new topics",
    description: "New topics land here after a scheduled run or a search.",
  },
  saved: {
    icon: BookmarkIcon,
    title: "No saved topics",
    description: "Save a topic from New to keep it for drafts.",
  },
  skipped: {
    icon: XIcon,
    title: "Nothing skipped",
    description: "Topics you skip land here. You can restore them anytime.",
  },
};

// Empty tab, per status; with a brand filter it names the brand and offers "Show all brands".
export const TopicsEmpty = ({ tab, brand, searchHref }: TopicsEmptyProps) => {
  const copy = COPY[tab];
  const title = brand ? `${copy.title} for ${brand.name}` : copy.title;

  return (
    <EmptyState
      icon={copy.icon}
      title={title}
      description={copy.description}
      action={
        <>
          {tab === "new" ? (
            <Button asChild>
              <Link href={searchHref}>
                <SearchIcon aria-hidden />
                Search for topics
              </Link>
            </Button>
          ) : (
            <Button asChild variant="outline">
              <Link href={topicsHref({ brandId: brand?.id ?? null })}>Go to New</Link>
            </Button>
          )}
          {brand ? (
            <Button asChild variant="outline">
              <Link href={topicsHref({ status: tab })}>Show all brands</Link>
            </Button>
          ) : null}
        </>
      }
    />
  );
};
