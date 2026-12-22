import { Skeleton } from "@/components/ui/skeleton";

// Fallback while the session is checked; matches the page header + one content block.
export const DashboardContentSkeleton = () => (
  <div aria-hidden="true" className="flex flex-col gap-6">
    <div className="space-y-2">
      <Skeleton className="h-8 w-40" />
      <Skeleton className="h-4 w-64 max-w-full" />
    </div>
    <Skeleton className="h-48 w-full" />
  </div>
);
