import { Badge } from "@/components/ui/badge";
import type { DraftStatus } from "@/features/blog/draft-status";
import { draftStatusLabel } from "@/features/drafts/format";
import { cn } from "@/lib/utils";

type DraftStatusBadgeProps = {
  status: DraftStatus;
  className?: string;
};

const TONE: Record<DraftStatus, string> = {
  generating: "bg-secondary text-secondary-foreground",
  pending_review: "bg-primary text-primary-foreground",
  approved: "bg-accent text-accent-foreground",
  published: "bg-secondary text-secondary-foreground",
  rejected: "border-border bg-transparent text-muted-foreground",
  failed: "bg-destructive/10 text-destructive dark:bg-destructive/20",
};

export const DraftStatusBadge = ({ status, className }: DraftStatusBadgeProps) => (
  <Badge className={cn(TONE[status], className)}>
    <span className="sr-only">Status: </span>
    {draftStatusLabel(status)}
  </Badge>
);
