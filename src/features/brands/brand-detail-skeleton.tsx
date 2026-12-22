import { Skeleton } from "@/components/ui/skeleton";

const FIELDS = ["h-touch", "h-32", "h-32"] as const;
const SOURCE_LISTS = ["rss", "subreddits", "queries"] as const;
const MODULE_ROWS = [1, 2, 3, 4, 5, 6] as const;

// Same footprint as BrandDetail: back link, title, Details form, Schedule, Modules, Delete block.
export const BrandDetailSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-6">
    <div className="flex flex-col gap-1">
      <Skeleton className="h-touch w-24" />
      <div className="space-y-2">
        <Skeleton className="h-8 w-48 max-w-full" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
    </div>
    <div className="flex flex-col gap-6 rounded-xl p-4 ring-1 ring-foreground/10 md:p-6">
      <Skeleton className="h-5 w-20" />
      {FIELDS.map((height, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 w-full max-w-md" />
          <Skeleton className={`${height} w-full rounded-lg`} />
        </div>
      ))}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Skeleton className="h-touch w-full rounded-lg sm:w-40" />
        <Skeleton className="h-touch w-full rounded-lg sm:w-40" />
      </div>
    </div>
    <div className="flex flex-col gap-4 rounded-xl p-4 ring-1 ring-foreground/10 md:p-6">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-touch w-full rounded-lg sm:max-w-xs" />
      {SOURCE_LISTS.map((list) => (
        <div key={list} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-touch w-full rounded-lg" />
          <Skeleton className="h-touch w-full rounded-lg" />
        </div>
      ))}
    </div>
    <div className="flex flex-col gap-4 rounded-xl p-4 ring-1 ring-foreground/10 md:p-6">
      <Skeleton className="h-5 w-24" />
      {MODULE_ROWS.map((row) => (
        <div key={row} className="flex items-center justify-between gap-4">
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-full max-w-sm" />
          </div>
          <Skeleton className="h-5 w-8 rounded-full" />
        </div>
      ))}
    </div>
    <Skeleton className="h-36 w-full rounded-xl" />
  </div>
);
