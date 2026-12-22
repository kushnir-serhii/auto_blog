import Link from "next/link";
import { ChevronLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BRANDS_PATH } from "@/features/brands/format";

export const BackToBrandsLink = () => (
  <Button asChild variant="ghost" size="sm" className="-ml-3 self-start text-muted-foreground">
    <Link href={BRANDS_PATH}>
      <ChevronLeftIcon aria-hidden />
      Brands
    </Link>
  </Button>
);
