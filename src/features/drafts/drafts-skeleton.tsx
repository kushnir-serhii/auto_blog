import { Skeleton } from "@/components/ui/skeleton";

const CARDS = 4;

// Same footprint as DraftsContent: tabs + brand filter, then draft cards.
export const DraftsSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-4">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <Skeleton className="h-26 w-full rounded-xl sm:h-13 sm:w-md" />
      <Skeleton className="h-touch w-full rounded-lg sm:w-72" />
    </div>
    <div className="flex flex-col gap-3">
      {Array.from({ length: CARDS }, (_, index) => (
        <div key={index} className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-20 rounded-4xl" />
            <Skeleton className="h-3 w-40" />
          </div>
          <Skeleton className="h-5 w-4/5" />
          <Skeleton className="h-4 w-3/5" />
          <Skeleton className="h-3 w-32" />
        </div>
      ))}
    </div>
  </div>
);
