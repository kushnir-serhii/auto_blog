import { Skeleton } from "@/components/ui/skeleton";

// Same footprint as DraftDetail: back link, title + meta, actions, details, preview.
export const DraftDetailSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-6">
    <div className="flex flex-col gap-2">
      <Skeleton className="h-touch w-24 rounded-lg" />
      <Skeleton className="h-8 w-4/5" />
      <Skeleton className="h-5 w-64 max-w-full" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>
    <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <Skeleton className="h-4 w-72 max-w-full" />
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Skeleton className="col-span-2 h-touch rounded-lg sm:w-28" />
        <Skeleton className="h-touch rounded-lg sm:w-24" />
        <Skeleton className="h-touch rounded-lg sm:w-32" />
      </div>
    </div>
    <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <Skeleton className="h-5 w-28" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
    </div>
    <div className="flex flex-col gap-3 rounded-xl bg-card p-6 ring-1 ring-foreground/10">
      <Skeleton className="h-6 w-1/2" />
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton key={index} className="h-4 w-full" />
      ))}
      <Skeleton className="h-4 w-3/4" />
    </div>
  </div>
);
