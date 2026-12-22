import { Skeleton } from "@/components/ui/skeleton";

const ROWS = 8;

// Same footprint as UsageContent: summary caption + 4 tiles, list heading, rows.
export const UsageSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-6">
    <div className="space-y-3">
      <Skeleton className="h-5 w-48" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-22 rounded-xl" />
        ))}
      </div>
    </div>
    <div className="space-y-3">
      <Skeleton className="h-6 w-full max-w-xs" />
      <div className="divide-y overflow-hidden rounded-xl border bg-card">
        {Array.from({ length: ROWS }, (_, index) => (
          <div key={index} className="space-y-2 px-4 py-3 lg:flex lg:items-center lg:gap-6 lg:space-y-0 lg:py-5">
            <Skeleton className="h-4 w-3/5 lg:w-32" />
            <Skeleton className="h-3 w-4/5 lg:h-4 lg:flex-1" />
            <Skeleton className="h-3 w-2/5 lg:h-4 lg:w-24" />
          </div>
        ))}
      </div>
    </div>
  </div>
);
