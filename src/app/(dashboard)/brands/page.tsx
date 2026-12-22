import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { BrandsContent } from "@/features/brands/brands-content";
import { BrandsDeletedNotice } from "@/features/brands/brands-deleted-notice";
import { BrandsEmpty } from "@/features/brands/brands-empty";
import { BrandsSkeleton } from "@/features/brands/brands-skeleton";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Brands" };

const DESCRIPTION = "What the scout looks for, in which languages, and which modules are on.";

// Without Supabase env: static empty state (the shell banner explains why). With env: the session and
// ?deleted= (after deleting a brand) are read inside <Suspense>, so the header stays in the static shell.
const BrandsPage = ({ searchParams }: PageProps<"/brands">) => (
  <>
    <PageHeader title="Brands" description={DESCRIPTION} />
    {isSupabaseConfigured() ? (
      <>
        <Suspense fallback={null}>
          <BrandsDeletedNotice searchParams={searchParams} />
        </Suspense>
        <Suspense fallback={<BrandsSkeleton />}>
          <BrandsContent />
        </Suspense>
      </>
    ) : (
      <BrandsEmpty />
    )}
  </>
);

export default BrandsPage;
