import type { Metadata } from "next";
import Link from "next/link";
import { LightbulbIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Topics" };

const TopicsPage = () => (
  <>
    <PageHeader title="Topics" description="Ideas the scout found, scored and ranked." />
    <EmptyState
      icon={LightbulbIcon}
      title="No topics yet"
      description="The scout will post here after its first run. You also get the top picks in Telegram."
      action={
        <Button asChild variant="outline">
          <Link href="/brands">Set up a brand</Link>
        </Button>
      }
    />
  </>
);

export default TopicsPage;
