import Link from "next/link";
import { SearchXIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { BrandPageHeader } from "@/features/brands/brand-page-header";
import { BRANDS_PATH } from "@/features/brands/format";

// Missing, malformed or another owner's brand id (all look the same, so nothing leaks).
const BrandNotFound = () => (
  <>
    <BrandPageHeader title="Brand not found" />
    <EmptyState
      icon={SearchXIcon}
      title="This brand isn't here"
      description="It may have been deleted, or the link is wrong."
      action={
        <Button asChild>
          <Link href={BRANDS_PATH}>Back to brands</Link>
        </Button>
      }
    />
  </>
);

export default BrandNotFound;
