import { deleteBrandAction, updateBrandAction } from "@/features/brands/actions";
import { BrandDelete } from "@/features/brands/brand-delete";
import { BrandFlashNotice } from "@/features/brands/brand-flash-notice";
import { BrandForm } from "@/features/brands/brand-form";
import { brandToFormValues } from "@/features/brands/brand-form-state";
import { BrandPageHeader } from "@/features/brands/brand-page-header";
import { BrandSection } from "@/features/brands/brand-section";
import type { BrandDetail as BrandDetailData } from "@/lib/db/brands";

type BrandDetailProps = {
  brand: BrandDetailData;
  // Just created (?created=1): one-time notice.
  created: boolean;
};

export const BrandDetail = ({ brand, created }: BrandDetailProps) => (
  <>
    <BrandPageHeader title={brand.name} description="Prompts and languages the scout uses for this brand." />
    {created ? (
      <BrandFlashNotice
        title="Brand created."
        description="All modules are off and the schedule is manual only until you change them."
      />
    ) : null}
    <BrandSection id="brand-details-heading" title="Details">
      <BrandForm
        key={brand.id}
        mode="edit"
        action={updateBrandAction.bind(null, brand.id)}
        initialValues={brandToFormValues(brand)}
      />
    </BrandSection>
    {/* Slice 4 adds the Modules and Schedule sections here (BrandSection each), above Delete. */}
    <BrandDelete brandName={brand.name} action={deleteBrandAction.bind(null, brand.id)} />
  </>
);
