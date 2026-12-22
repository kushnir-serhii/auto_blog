"use client";

import { RotateCwIcon } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { BrandsError } from "@/features/brands/brands-error";

type BrandsErrorPageProps = {
  error: unknown;
  retry: () => void;
};

// Unexpected render errors; expected data errors are handled inside BrandsContent.
const BrandsErrorPage = ({ retry }: BrandsErrorPageProps) => (
  <>
    <PageHeader title="Brands" description="What the scout looks for, in which languages, and which modules are on." />
    <BrandsError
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

export default BrandsErrorPage;
