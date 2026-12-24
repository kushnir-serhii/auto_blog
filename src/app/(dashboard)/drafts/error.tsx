"use client";

import { RotateCwIcon } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { DraftsError } from "@/features/drafts/drafts-error";
import { DRAFTS_DESCRIPTION } from "@/features/drafts/format";

type DraftsErrorPageProps = {
  error: unknown;
  retry: () => void;
};

// Unexpected render errors; expected data errors are handled inside DraftsContent.
const DraftsErrorPage = ({ retry }: DraftsErrorPageProps) => (
  <>
    <PageHeader title="Drafts" description={DRAFTS_DESCRIPTION} />
    <DraftsError
      title="Drafts didn't load"
      message="Something went wrong on our side. Try again."
      action={
        <Button variant="outline" onClick={() => retry()}>
          <RotateCwIcon aria-hidden />
          Try again
        </Button>
      }
    />
  </>
);

export default DraftsErrorPage;
