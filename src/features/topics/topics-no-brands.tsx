import Link from "next/link";
import { PlusIcon, StoreIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { NEW_BRAND_PATH } from "@/features/brands/format";

// No brands yet, so the scout has nothing to search for.
export const TopicsNoBrands = () => (
  <EmptyState
    icon={StoreIcon}
    title="No brands yet"
    description="Add a brand so the scout knows what to look for. Its topics show up here."
    action={
      <Button asChild>
        <Link href={NEW_BRAND_PATH}>
          <PlusIcon aria-hidden />
          Add a brand
        </Link>
      </Button>
    }
  />
);
