import { Skeleton } from "@/components/ui/skeleton";

const CARDS = 2;

// Same footprint as BrandList: count + button row, then cards.
export const BrandsSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-4">
    <div className="flex items-center justify-between gap-4">
      <Skeleton className="h-4 w-16" />
      <Skeleton className="h-touch w-32 rounded-lg" />
    </div>
    <div className="grid gap-3 lg:grid-cols-2">
      {Array.from({ length: CARDS }, (_, index) => (
        <div key={index} className="flex flex-col gap-3 rounded-xl p-4 ring-1 ring-foreground/10">
          <div className="flex items-start justify-between gap-3">
            <Skeleton className="h-5 w-2/5" />
            <Skeleton className="h-5 w-16 rounded-4xl" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </div>
          <Skeleton className="h-4 w-48 max-w-full" />
          <Skeleton className="h-4 w-28" />
        </div>
      ))}
    </div>
  </div>
);
