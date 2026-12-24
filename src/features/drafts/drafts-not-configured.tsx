import Link from "next/link";
import { FileTextIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

// Static: no Supabase env. The shell banner already says why.
export const DraftsNotConfigured = () => (
  <EmptyState
    icon={FileTextIcon}
    title="No drafts yet"
    description="Drafts show here once Supabase is connected. Nothing is published until you approve it."
    action={
      <Button asChild variant="outline">
        <Link href="/topics">Browse topics</Link>
      </Button>
    }
  />
);
