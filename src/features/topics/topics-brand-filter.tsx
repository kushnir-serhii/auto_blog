"use client";

import { useId, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { topicsHref } from "@/features/topics/format";
import type { TopicTab } from "@/features/topics/format";

type TopicsBrandFilterProps = {
  status: TopicTab;
  brandId: string | null;
  brands: ReadonlyArray<{ id: string; name: string }>;
};

// ?brand= filter; picking a brand keeps the tab and goes back to page 1.
export const TopicsBrandFilter = ({ status, brandId, brands }: TopicsBrandFilterProps) => {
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
          startTransition(() => router.push(topicsHref({ status, brandId: next })));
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
