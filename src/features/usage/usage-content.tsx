import { UsageEmpty } from "@/features/usage/usage-empty";
import { UsageError } from "@/features/usage/usage-error";
import { UsageEventsSection } from "@/features/usage/usage-events-section";
import { UsageNotConfigured } from "@/features/usage/usage-not-configured";
import { UsageRetryButton } from "@/features/usage/usage-retry-button";
import { UsageSummary } from "@/features/usage/usage-summary";
import { parsePageParam } from "@/features/usage/format";
import { getUsageEvents, getUsageSummary } from "@/lib/db/usage";

const USAGE_PAGE_SIZE = 20;

type UsageContentProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Request-time (session cookie + ?page=): render inside <Suspense>.
export const UsageContent = async ({ searchParams }: UsageContentProps) => {
  const page = parsePageParam((await searchParams).page);
  const [summary, events] = await Promise.all([
    getUsageSummary(),
    getUsageEvents({ page, pageSize: USAGE_PAGE_SIZE }),
  ]);

  if (summary.status === "not_configured" || events.status === "not_configured") return <UsageNotConfigured />;
  if (summary.status === "error") return <UsageError message={summary.message} action={<UsageRetryButton />} />;
  if (events.status === "error") return <UsageError message={events.message} action={<UsageRetryButton />} />;

  return (
    <>
      <UsageSummary summary={summary} />
      {events.total === 0 ? <UsageEmpty /> : <UsageEventsSection data={events} />}
    </>
  );
};
