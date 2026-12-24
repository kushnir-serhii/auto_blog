import { Skeleton } from "@/components/ui/skeleton";
import { DraftsSkeleton } from "@/features/drafts/drafts-skeleton";

const DraftsLoading = () => (
  <div aria-hidden="true" className="flex flex-col gap-6">
    <div className="space-y-2">
      <Skeleton className="h-8 w-28" />
      <Skeleton className="h-4 w-72 max-w-full" />
    </div>
    <DraftsSkeleton />
  </div>
);

export default DraftsLoading;
