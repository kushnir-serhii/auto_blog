import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { DraftsContent } from "@/features/drafts/drafts-content";
import { DraftsNotConfigured } from "@/features/drafts/drafts-not-configured";
import { DraftsSkeleton } from "@/features/drafts/drafts-skeleton";
import { DRAFTS_DESCRIPTION } from "@/features/drafts/format";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Drafts" };

// Without Supabase env: static empty state. With env: the session and ?tab= / ?brand= / ?page= are
// read inside <Suspense>, so the header stays in the static shell.
const DraftsPage = ({ searchParams }: PageProps<"/drafts">) => (
  <>
    <PageHeader title="Drafts" description={DRAFTS_DESCRIPTION} />
    {isSupabaseConfigured() ? (
      <Suspense fallback={<DraftsSkeleton />}>
        <DraftsContent searchParams={searchParams} />
      </Suspense>
    ) : (
      <DraftsNotConfigured />
    )}
  </>
);

export default DraftsPage;
