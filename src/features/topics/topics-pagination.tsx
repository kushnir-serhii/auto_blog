import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { topicsHref } from "@/features/topics/format";
import type { TopicTab } from "@/features/topics/format";

type TopicsPaginationProps = {
  status: TopicTab;
  brandId: string | null;
  page: number;
  pageCount: number;
};

export const TopicsPagination = ({ status, brandId, page, pageCount }: TopicsPaginationProps) => {
  if (pageCount <= 1) return null;
  const hasPrev = page > 1;
  const hasNext = page < pageCount;

  return (
    <nav aria-label="Topic pages" className="flex items-center justify-between gap-3">
      {hasPrev ? (
        <Button asChild variant="outline">
          <Link href={topicsHref({ status, brandId, page: page - 1 })} rel="prev">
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
          <Link href={topicsHref({ status, brandId, page: page + 1 })} rel="next">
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
