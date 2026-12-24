import Link from "next/link";
import { SearchXIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { topicsHref } from "@/features/topics/format";
import type { TopicTab } from "@/features/topics/format";

type TopicsBrandNotFoundProps = {
  status: TopicTab;
};

// ?brand= isn't one of the owner's brands (deleted, or a bad link).
export const TopicsBrandNotFound = ({ status }: TopicsBrandNotFoundProps) => (
  <EmptyState
    icon={SearchXIcon}
    title="Brand not found"
    description="This brand isn't in your list. It may have been deleted."
    action={
      <Button asChild variant="outline">
        <Link href={topicsHref({ status })}>Show all brands</Link>
      </Button>
    }
  />
);
