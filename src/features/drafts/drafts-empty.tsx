import Link from "next/link";
import { CheckCircle2Icon, FileTextIcon, SendIcon, XCircleIcon } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { draftsHref } from "@/features/drafts/format";
import type { DraftTab } from "@/features/drafts/format";

type DraftsEmptyProps = {
  tab: DraftTab;
  // The filtered brand; null = all brands.
  brand: { id: string; name: string } | null;
};

const COPY: Record<DraftTab, { icon: LucideIcon; title: string; description: string }> = {
  review: {
    icon: FileTextIcon,
    title: "Nothing to review",
    description: "Press Blog draft on a topic. The draft lands here for you to read and approve.",
  },
  approved: {
    icon: CheckCircle2Icon,
    title: "No approved drafts",
    description: "Approve a draft in To review. Approved drafts wait here until you publish them.",
  },
  published: {
    icon: SendIcon,
    title: "Nothing published yet",
    description: "Published posts show here with a link to their commit.",
  },
  rejected: {
    icon: XCircleIcon,
    title: "No rejected drafts",
    description: "Drafts you reject land here. Their topics go back to Saved.",
  },
};

// Empty tab, per status; with a brand filter it names the brand and offers "Show all brands".
export const DraftsEmpty = ({ tab, brand }: DraftsEmptyProps) => {
  const copy = COPY[tab];
  return (
    <EmptyState
      icon={copy.icon}
      title={brand ? `${copy.title} for ${brand.name}` : copy.title}
      description={copy.description}
      action={
        <>
          {tab === "review" ? (
            <Button asChild variant="outline">
              <Link href="/topics?status=saved">Open saved topics</Link>
            </Button>
          ) : (
            <Button asChild variant="outline">
              <Link href={draftsHref({ brandId: brand?.id ?? null })}>Go to To review</Link>
            </Button>
          )}
          {brand ? (
            <Button asChild variant="outline">
              <Link href={draftsHref({ tab })}>Show all brands</Link>
            </Button>
          ) : null}
        </>
      }
    />
  );
};
