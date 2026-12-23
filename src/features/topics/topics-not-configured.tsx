import Link from "next/link";
import { LightbulbIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { BRANDS_PATH } from "@/features/brands/format";

// Static: no Supabase env. The shell banner already says why.
export const TopicsNotConfigured = () => (
  <EmptyState
    icon={LightbulbIcon}
    title="No topics yet"
    description="Topics show here once Supabase is connected and the scout has run."
    action={
      <Button asChild variant="outline">
        <Link href={BRANDS_PATH}>Set up a brand</Link>
      </Button>
    }
  />
);
