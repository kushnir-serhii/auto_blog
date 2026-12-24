import Link from "next/link";
import { ChevronLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DRAFTS_PATH } from "@/features/drafts/format";

type BackToDraftsLinkProps = {
  // The list tab the draft belongs to, e.g. /drafts?tab=approved.
  href?: string;
};

export const BackToDraftsLink = ({ href = DRAFTS_PATH }: BackToDraftsLinkProps) => (
  <Button asChild variant="ghost" size="sm" className="-ml-3 self-start text-muted-foreground">
    <Link href={href}>
      <ChevronLeftIcon aria-hidden />
      Drafts
    </Link>
  </Button>
);
