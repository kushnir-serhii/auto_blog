import { deleteBrandAction, updateBrandAction } from "@/features/brands/actions";
import { BrandDelete } from "@/features/brands/brand-delete";
import { BrandFlashNotice } from "@/features/brands/brand-flash-notice";
import { BrandForm } from "@/features/brands/brand-form";
import { BrandModulesSection } from "@/features/brands/brand-modules-section";
import { BrandScheduleSection } from "@/features/brands/brand-schedule-section";
import { brandToFormValues } from "@/features/brands/brand-form-state";
import { BrandPageHeader } from "@/features/brands/brand-page-header";
import { BrandSection } from "@/features/brands/brand-section";
import type { ScoutRunPollState } from "@/features/scout/search-now-state";
import type { BrandDetail as BrandDetailData } from "@/lib/db/brands";

type BrandDetailProps = {
  brand: BrandDetailData;
  // Just created (?created=1): one-time notice.
  created: boolean;
  // The brand's newest scout run for the Search now block.
  lastRun: ScoutRunPollState;
};

export const BrandDetail = ({ brand, created, lastRun }: BrandDetailProps) => (
  <>
    <BrandPageHeader title={brand.name} description="Prompts, languages, modules and the scout schedule for this brand." />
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
    <BrandScheduleSection brandId={brand.id} schedule={brand.schedule} lastRun={lastRun} />
    <BrandModulesSection brandId={brand.id} modules={brand.modules} blogWriter={brand.blogWriter} />
    <BrandDelete brandName={brand.name} action={deleteBrandAction.bind(null, brand.id)} />
  </>
);
