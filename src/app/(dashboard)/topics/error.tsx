"use client";

import { RotateCwIcon } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { TOPICS_DESCRIPTION } from "@/features/topics/format";
import { TopicsError } from "@/features/topics/topics-error";

type TopicsErrorPageProps = {
  error: unknown;
  retry: () => void;
};

// Unexpected render errors; expected data errors are handled inside TopicsContent.
const TopicsErrorPage = ({ retry }: TopicsErrorPageProps) => (
  <>
    <PageHeader title="Topics" description={TOPICS_DESCRIPTION} />
    <TopicsError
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

export default TopicsErrorPage;
