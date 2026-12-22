import { BrandList } from "@/features/brands/brand-list";
import { BrandsEmpty } from "@/features/brands/brands-empty";
import { BrandsError } from "@/features/brands/brands-error";
import { BrandsRetryButton } from "@/features/brands/brands-retry-button";
import { listBrands } from "@/lib/db/brands";

// Request-time (session cookie): render inside <Suspense>.
export const BrandsContent = async () => {
  const result = await listBrands();

  switch (result.status) {
    case "ok":
      return result.brands.length === 0 ? <BrandsEmpty /> : <BrandList brands={result.brands} />;
    case "not_configured":
      return <BrandsEmpty />;
    case "not_found":
      // listBrands never returns it; treat as an empty list rather than an error.
      return <BrandsEmpty />;
    case "error":
      return <BrandsError message={result.message} action={<BrandsRetryButton />} />;
    default: {
      const unreachable: never = result;
      return unreachable;
    }
  }
};
