import type { Metadata } from "next";
import { StoreIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Brands" };

const BrandsPage = () => (
  <>
    <PageHeader title="Brands" description="Sources, languages and modules per brand." />
    <EmptyState
      icon={StoreIcon}
      title="No brands yet"
      description="Add a brand to tell the scout what to look for and where to post."
      action={
        <Button disabled aria-describedby="brands-soon">
          Add brand
        </Button>
      }
    >
      <p id="brands-soon" className="text-xs text-muted-foreground">
        Brand setup is coming soon.
      </p>
    </EmptyState>
  </>
);

export default BrandsPage;
