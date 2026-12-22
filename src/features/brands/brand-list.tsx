import { AddBrandButton } from "@/features/brands/add-brand-button";
import { BrandCard } from "@/features/brands/brand-card";
import type { BrandListItem } from "@/lib/db/brands";

type BrandListProps = {
  brands: BrandListItem[];
};

// Few brands per owner, so no pagination: the grid just grows.
export const BrandList = ({ brands }: BrandListProps) => (
  <section aria-labelledby="brands-count" className="flex flex-col gap-4">
    <div className="flex items-center justify-between gap-4">
      <p id="brands-count" className="text-sm text-muted-foreground tabular-nums">
        {brands.length} {brands.length === 1 ? "brand" : "brands"}
      </p>
      <AddBrandButton />
    </div>
    <ul className="grid gap-3 lg:grid-cols-2">
      {brands.map((brand) => (
        <BrandCard key={brand.id} brand={brand} />
      ))}
    </ul>
  </section>
);
