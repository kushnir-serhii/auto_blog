import { notFound } from "next/navigation";
import { BrandDetail } from "@/features/brands/brand-detail";
import { BrandPageHeader } from "@/features/brands/brand-page-header";
import { BrandUnavailable } from "@/features/brands/brand-unavailable";
import { BrandsError } from "@/features/brands/brands-error";
import { BrandsRetryButton } from "@/features/brands/brands-retry-button";
import { toLastRunState } from "@/features/scout/search-now-state";
import { getBrand } from "@/lib/db/brands";
import { getLastScoutRun } from "@/lib/db/scout";

type BrandDetailContentProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Request-time (session cookie, params): render inside <Suspense>. A missing, malformed or other
// owner's id is not_found from the data layer → the route's not-found.tsx.
export const BrandDetailContent = async ({ params, searchParams }: BrandDetailContentProps) => {
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  const [result, lastRun] = await Promise.all([getBrand(id), getLastScoutRun(id)]);

  switch (result.status) {
    case "ok":
      return <BrandDetail brand={result.brand} created={created === "1"} lastRun={toLastRunState(lastRun)} />;
    case "not_found":
      return notFound();
    case "not_configured":
      return <BrandUnavailable />;
    case "error":
      return (
        <>
          <BrandPageHeader title="Brand" />
          <BrandsError title="Brand didn't load" message={result.message} action={<BrandsRetryButton />} />
        </>
      );
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
};
