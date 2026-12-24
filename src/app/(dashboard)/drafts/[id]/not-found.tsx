import Link from "next/link";
import { SearchXIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { DraftPageHeader } from "@/features/drafts/draft-page-header";
import { DRAFTS_PATH } from "@/features/drafts/format";

// Missing, malformed or another owner's draft id (all look the same, so nothing leaks).
const DraftNotFound = () => (
  <div className="flex flex-col gap-6">
    <DraftPageHeader title="Draft not found" />
    <EmptyState
      icon={SearchXIcon}
      title="This draft isn't here"
      description="It may have been removed, or the link is wrong."
      action={
        <Button asChild>
          <Link href={DRAFTS_PATH}>Back to drafts</Link>
        </Button>
      }
    />
  </div>
);

export default DraftNotFound;
