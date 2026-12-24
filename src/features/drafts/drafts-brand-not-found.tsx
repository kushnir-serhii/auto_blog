import Link from "next/link";
import { SearchXIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { draftsHref } from "@/features/drafts/format";
import type { DraftTab } from "@/features/drafts/format";

type DraftsBrandNotFoundProps = {
  tab: DraftTab;
};

// ?brand= isn't one of the owner's brands (deleted, or a bad link).
export const DraftsBrandNotFound = ({ tab }: DraftsBrandNotFoundProps) => (
  <EmptyState
    icon={SearchXIcon}
    title="Brand not found"
    description="This brand isn't in your list. It may have been deleted."
    action={
      <Button asChild variant="outline">
        <Link href={draftsHref({ tab })}>Show all brands</Link>
      </Button>
    }
  />
);
