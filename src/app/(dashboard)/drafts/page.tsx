import type { Metadata } from "next";
import Link from "next/link";
import { FileTextIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Drafts" };

const DraftsPage = () => (
  <>
    <PageHeader title="Drafts" description="Posts waiting for your review." />
    <EmptyState
      icon={FileTextIcon}
      title="No drafts yet"
      description="Ask for a draft from any topic. Nothing is published until you approve it."
      action={
        <Button asChild variant="outline">
          <Link href="/topics">Browse topics</Link>
        </Button>
      }
    />
  </>
);

export default DraftsPage;
