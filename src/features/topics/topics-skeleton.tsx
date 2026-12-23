import { Skeleton } from "@/components/ui/skeleton";

const CARDS = 4;

// Same footprint as TopicsContent: search (a button on mobile, the panel from sm up), tabs + brand
// filter, then topic cards.
export const TopicsSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-4">
    <Skeleton className="h-touch w-full rounded-lg sm:hidden" />
    <div className="hidden flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:flex">
      <Skeleton className="h-5 w-36" />
      <div className="flex flex-col gap-4 md:flex-row">
        <Skeleton className="h-touch w-full rounded-lg md:w-56" />
        <Skeleton className="h-20 w-full flex-1 rounded-lg" />
      </div>
      <Skeleton className="h-touch w-28 rounded-lg" />
    </div>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <Skeleton className="h-13 w-full rounded-xl sm:w-80" />
      <Skeleton className="h-touch w-full rounded-lg sm:w-72" />
    </div>
    <div className="flex flex-col gap-3">
      {Array.from({ length: CARDS }, (_, index) => (
        <div key={index} className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-5 w-10 rounded-4xl" />
          </div>
          <Skeleton className="h-5 w-4/5" />
          <Skeleton className="h-4 w-full" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-4 w-2/5" />
          </div>
          <div className="flex gap-2 border-t border-border pt-3">
            <Skeleton className="h-touch flex-1 rounded-lg sm:w-24 sm:flex-none" />
            <Skeleton className="h-touch flex-1 rounded-lg sm:w-24 sm:flex-none" />
          </div>
        </div>
      ))}
    </div>
  </div>
);
