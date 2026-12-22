import Link from "next/link";
import { StoreIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { BrandPageHeader } from "@/features/brands/brand-page-header";
import { BRANDS_PATH } from "@/features/brands/format";

// Supabase not configured: there is no brand to load (the shell banner explains why).
export const BrandUnavailable = () => (
  <>
    <BrandPageHeader title="Brand" />
    <EmptyState
      icon={StoreIcon}
      title="Brand can't be loaded"
      description="Brands live in the database, and Supabase isn't configured here."
      action={
        <Button asChild variant="outline">
          <Link href={BRANDS_PATH}>Back to brands</Link>
        </Button>
      }
    />
  </>
);
