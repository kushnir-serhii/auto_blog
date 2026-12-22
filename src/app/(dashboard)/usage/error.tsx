"use client";

import { RotateCwIcon } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { UsageError } from "@/features/usage/usage-error";

type UsageErrorPageProps = {
  error: unknown;
  retry: () => void;
};

// Unexpected render errors; expected data errors are handled inside UsageContent.
const UsageErrorPage = ({ retry }: UsageErrorPageProps) => (
  <>
    <PageHeader title="Usage" description="What each paid call cost, in coins and USD." />
    <UsageError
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

export default UsageErrorPage;
