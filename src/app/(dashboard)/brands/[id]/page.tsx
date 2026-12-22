import type { Metadata } from "next";
import { Suspense } from "react";
import { BrandDetailContent } from "@/features/brands/brand-detail-content";
import { BrandDetailSkeleton } from "@/features/brands/brand-detail-skeleton";
import { BrandUnavailable } from "@/features/brands/brand-unavailable";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Brand" };

// Without Supabase env: static notice. With env: params, ?created= and the session are read inside
// <Suspense>; the title is the brand name, so the header streams in with the data.
const BrandPage = ({ params, searchParams }: PageProps<"/brands/[id]">) =>
  isSupabaseConfigured() ? (
    <Suspense fallback={<BrandDetailSkeleton />}>
      <BrandDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  ) : (
    <BrandUnavailable />
  );

export default BrandPage;
