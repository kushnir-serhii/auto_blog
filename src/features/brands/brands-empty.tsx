import { StoreIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { AddBrandButton } from "@/features/brands/add-brand-button";

// No brands for this owner (or Supabase not configured).
export const BrandsEmpty = () => (
  <EmptyState
    icon={StoreIcon}
    title="No brands yet"
    description="A brand tells the scout what to look for: its niche, voice, languages and sources."
    action={<AddBrandButton />}
  />
);
