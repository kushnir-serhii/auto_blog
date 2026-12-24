"use client";

import { RotateCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DraftPageHeader } from "@/features/drafts/draft-page-header";
import { DraftsError } from "@/features/drafts/drafts-error";

type DraftErrorPageProps = {
  error: unknown;
  retry: () => void;
};

// Unexpected render errors; expected data errors are handled inside DraftDetailContent.
const DraftErrorPage = ({ retry }: DraftErrorPageProps) => (
  <div className="flex flex-col gap-6">
    <DraftPageHeader title="Draft" />
    <DraftsError
      title="Draft didn't load"
      message="Something went wrong on our side. Try again."
      action={
        <Button variant="outline" onClick={() => retry()}>
          <RotateCwIcon aria-hidden />
          Try again
        </Button>
      }
    />
  </div>
);

export default DraftErrorPage;
