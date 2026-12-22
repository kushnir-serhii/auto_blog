import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { UsageContent } from "@/features/usage/usage-content";
import { UsageNotConfigured } from "@/features/usage/usage-not-configured";
import { UsageSkeleton } from "@/features/usage/usage-skeleton";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Usage" };

// Without Supabase env: static empty tiles (route stays ○). With env: ?page= and the session are
// read inside <Suspense>, so the header stays in the static shell.
const UsagePage = ({ searchParams }: PageProps<"/usage">) => (
  <>
    <PageHeader title="Usage" description="What each paid call cost, in coins and USD." />
    {isSupabaseConfigured() ? (
      <Suspense fallback={<UsageSkeleton />}>
        <UsageContent searchParams={searchParams} />
      </Suspense>
    ) : (
      <UsageNotConfigured />
    )}
  </>
);

export default UsagePage;
