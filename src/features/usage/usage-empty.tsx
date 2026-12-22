import Link from "next/link";
import { GaugeIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

// No usage rows at all for this owner.
export const UsageEmpty = () => (
  <EmptyState
    icon={GaugeIcon}
    title="No paid calls yet"
    description="Every paid API call (scout runs, drafts, images) shows up here with its coins and real USD cost."
    action={
      <Button asChild variant="outline">
        <Link href="/topics">Browse topics</Link>
      </Button>
    }
  />
);
