import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { draftsHref } from "@/features/drafts/format";
import type { DraftTab } from "@/features/drafts/format";

type DraftsPaginationProps = {
  tab: DraftTab;
  brandId: string | null;
  page: number;
  pageCount: number;
};

export const DraftsPagination = ({ tab, brandId, page, pageCount }: DraftsPaginationProps) => {
  if (pageCount <= 1) return null;
  const hasPrev = page > 1;
  const hasNext = page < pageCount;

  return (
    <nav aria-label="Draft pages" className="flex items-center justify-between gap-3">
      {hasPrev ? (
        <Button asChild variant="outline">
          <Link href={draftsHref({ tab, brandId, page: page - 1 })} rel="prev">
            <ChevronLeftIcon aria-hidden />
            Newer
          </Link>
        </Button>
      ) : (
        <Button variant="outline" disabled>
          <ChevronLeftIcon aria-hidden />
          Newer
        </Button>
      )}
      <p className="text-sm text-muted-foreground tabular-nums">
        Page {page} of {pageCount}
      </p>
      {hasNext ? (
        <Button asChild variant="outline">
          <Link href={draftsHref({ tab, brandId, page: page + 1 })} rel="next">
            Older
            <ChevronRightIcon aria-hidden />
          </Link>
        </Button>
      ) : (
        <Button variant="outline" disabled>
          Older
          <ChevronRightIcon aria-hidden />
        </Button>
      )}
    </nav>
  );
};
