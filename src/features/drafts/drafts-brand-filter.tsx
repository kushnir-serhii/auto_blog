"use client";

import { useId, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { draftsHref } from "@/features/drafts/format";
import type { DraftTab } from "@/features/drafts/format";

type DraftsBrandFilterProps = {
  tab: DraftTab;
  brandId: string | null;
  brands: ReadonlyArray<{ id: string; name: string }>;
};

// ?brand= filter; picking a brand keeps the tab and goes back to page 1.
export const DraftsBrandFilter = ({ tab, brandId, brands }: DraftsBrandFilterProps) => {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex w-full items-center gap-3 sm:w-auto">
      <Label htmlFor={id} className="shrink-0">
        Brand
      </Label>
      <NativeSelect
        id={id}
        className="w-full min-w-0 sm:w-56"
        value={brandId ?? ""}
        aria-busy={pending}
        onChange={(event) => {
          const next = event.target.value || null;
          startTransition(() => router.push(draftsHref({ tab, brandId: next })));
        }}
      >
        <NativeSelectOption value="">All brands</NativeSelectOption>
        {brands.map((brand) => (
          <NativeSelectOption key={brand.id} value={brand.id}>
            {brand.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
};
