"use client";

import { RotateCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandPageHeader } from "@/features/brands/brand-page-header";
import { BrandsError } from "@/features/brands/brands-error";

type BrandErrorPageProps = {
  error: unknown;
  retry: () => void;
};

// Unexpected render errors; expected data errors are handled inside BrandDetailContent.
const BrandErrorPage = ({ retry }: BrandErrorPageProps) => (
  <>
    <BrandPageHeader title="Brand" />
    <BrandsError
      title="Brand didn't load"
      message="Something went wrong on our side. Try again."
      action={
        <Button variant="outline" onClick={() => retry()}>
          <RotateCwIcon aria-hidden />
          Try again
        </Button>
      }
    />
  </>
);

export default BrandErrorPage;
