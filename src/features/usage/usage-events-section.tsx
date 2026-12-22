import Link from "next/link";
import { Button } from "@/components/ui/button";
import { UsageEventsTable } from "@/features/usage/usage-events-table";
import { UsagePagination } from "@/features/usage/usage-pagination";
import { formatCount, totalPages, usagePageHref } from "@/features/usage/format";
import type { UsageEventsPage } from "@/lib/db/usage";

type UsageEventsSectionProps = {
  data: UsageEventsPage;
};

export const UsageEventsSection = ({ data }: UsageEventsSectionProps) => {
  const pageCount = totalPages(data.total, data.pageSize);
  const pastEnd = data.events.length === 0;

  return (
    <section aria-labelledby="usage-events-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="usage-events-heading" className="font-heading text-base font-semibold">
          Calls
        </h2>
        <p className="text-sm text-muted-foreground tabular-nums">
          {formatCount(data.total)} total · newest first · times in UTC
        </p>
      </div>
      {pastEnd ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-6 text-center">
          <p role="status" className="text-sm text-muted-foreground tabular-nums">
            Page {data.page} is past the end. There {pageCount === 1 ? "is 1 page" : `are ${pageCount} pages`}.
          </p>
          <Button asChild variant="outline">
            <Link href={usagePageHref(pageCount)}>Go to page {pageCount}</Link>
          </Button>
        </div>
      ) : (
        <UsageEventsTable events={data.events} />
      )}
      {pastEnd ? null : <UsagePagination page={data.page} pageCount={pageCount} />}
    </section>
  );
};
