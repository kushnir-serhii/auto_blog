import { Skeleton } from "@/components/ui/skeleton";

// Same footprint as SidebarAccount while the session is read.
export const SidebarAccountSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-1">
    <div className="flex min-h-touch items-center gap-3 px-1">
      <Skeleton className="size-8 shrink-0 rounded-full" />
      <Skeleton className="h-4 flex-1" />
    </div>
    <Skeleton className="h-touch w-full rounded-lg" />
  </div>
);
