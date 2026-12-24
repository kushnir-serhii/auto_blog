import type { Metadata } from "next";
import { Suspense } from "react";
import { DraftDetailContent } from "@/features/drafts/draft-detail-content";
import { DraftDetailSkeleton } from "@/features/drafts/draft-detail-skeleton";
import { DraftsNotConfigured } from "@/features/drafts/drafts-not-configured";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Draft" };

// Without Supabase env: static notice. With env: params and the session are read inside <Suspense>;
// the title is the article's, so the header streams in with the data.
const DraftPage = ({ params }: PageProps<"/drafts/[id]">) =>
  isSupabaseConfigured() ? (
    <Suspense fallback={<DraftDetailSkeleton />}>
      <DraftDetailContent params={params} />
    </Suspense>
  ) : (
    <DraftsNotConfigured />
  );

export default DraftPage;
