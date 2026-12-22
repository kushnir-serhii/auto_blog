import { BrandFlashNotice } from "@/features/brands/brand-flash-notice";

type BrandsDeletedNoticeProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Shown on /brands after deleteBrandAction redirects with ?deleted=1. Request-time: render inside <Suspense>.
export const BrandsDeletedNotice = async ({ searchParams }: BrandsDeletedNoticeProps) => {
  const { deleted } = await searchParams;
  return deleted === "1" ? <BrandFlashNotice title="Brand deleted." /> : null;
};
