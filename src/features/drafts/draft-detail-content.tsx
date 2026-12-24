import { notFound } from "next/navigation";
import { DraftDetail } from "@/features/drafts/draft-detail";
import { DraftPageHeader } from "@/features/drafts/draft-page-header";
import { DraftsError } from "@/features/drafts/drafts-error";
import { DraftsNotConfigured } from "@/features/drafts/drafts-not-configured";
import { DraftsRetryButton } from "@/features/drafts/drafts-retry-button";
import { requestTime } from "@/features/topics/format";
import { getDraft } from "@/lib/db/drafts";

type DraftDetailContentProps = {
  params: Promise<{ id: string }>;
};

// Request-time (session cookie, params): render inside <Suspense>. A missing, malformed or other
// owner's id is not_found from the data layer → the route's not-found.tsx.
export const DraftDetailContent = async ({ params }: DraftDetailContentProps) => {
  const { id } = await params;
  const result = await getDraft(id);

  switch (result.status) {
    case "ok":
      return <DraftDetail draft={result.draft} now={requestTime()} />;
    case "not_found":
      return notFound();
    case "not_configured":
      return <DraftsNotConfigured />;
    case "error":
      return (
        <div className="flex flex-col gap-6">
          <DraftPageHeader title="Draft" />
          <DraftsError title="Draft didn't load" message={result.message} action={<DraftsRetryButton />} />
        </div>
      );
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
};
