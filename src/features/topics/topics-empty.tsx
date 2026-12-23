import Link from "next/link";
import { BookmarkIcon, InboxIcon, XIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { topicsHref } from "@/features/topics/format";
import type { TopicTab } from "@/features/topics/format";
import { TopicsSearchLink } from "@/features/topics/topics-search-link";

type TopicsEmptyProps = {
  tab: TopicTab;
  // The filtered brand; null = all brands.
  brand: { id: string; name: string } | null;
};

const COPY: Record<TopicTab, { icon: LucideIcon; title: string; description: string }> = {
  new: {
    icon: InboxIcon,
    title: "No new topics",
    description: "New topics land here after a scheduled run or a search above.",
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
export const TopicsEmpty = ({ tab, brand }: TopicsEmptyProps) => {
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
            <TopicsSearchLink />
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
