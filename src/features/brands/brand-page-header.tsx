import { PageHeader } from "@/components/layout/page-header";
import { BackToBrandsLink } from "@/features/brands/back-to-brands-link";

type BrandPageHeaderProps = {
  title: string;
  description?: string;
};

// Back link + title for /brands/new and /brands/[id].
export const BrandPageHeader = ({ title, description }: BrandPageHeaderProps) => (
  <div className="flex min-w-0 flex-col gap-1">
    <BackToBrandsLink />
    <PageHeader title={title} description={description} />
  </div>
);
