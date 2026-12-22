import type { Metadata } from "next";
import { createBrandAction } from "@/features/brands/actions";
import { BrandForm } from "@/features/brands/brand-form";
import { EMPTY_BRAND_VALUES } from "@/features/brands/brand-form-state";
import { BrandPageHeader } from "@/features/brands/brand-page-header";
import { BrandSection } from "@/features/brands/brand-section";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Add brand" };

// No data to load: static. Without Supabase env the form shows but can't be submitted (the shell banner
// explains why).
const NewBrandPage = () => {
  const configured = isSupabaseConfigured();
  return (
    <>
      <BrandPageHeader title="Add brand" description="Tell the scout what to look for. You can change it later." />
      <BrandSection
        id="brand-details-heading"
        title="Details"
        description="Modules and the scout schedule are set on the brand page after you create it. Everything starts off."
      >
        <BrandForm mode="create" action={createBrandAction} initialValues={EMPTY_BRAND_VALUES} disabled={!configured} />
      </BrandSection>
    </>
  );
};

export default NewBrandPage;
