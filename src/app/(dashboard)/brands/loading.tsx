import { Skeleton } from "@/components/ui/skeleton";
import { BrandsSkeleton } from "@/features/brands/brands-skeleton";

const BrandsLoading = () => (
  <div aria-hidden="true" className="flex flex-col gap-6">
    <div className="space-y-2">
      <Skeleton className="h-8 w-28" />
      <Skeleton className="h-4 w-72 max-w-full" />
    </div>
    <BrandsSkeleton />
  </div>
);

export default BrandsLoading;
