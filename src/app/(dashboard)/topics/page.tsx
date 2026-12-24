import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { TOPICS_DESCRIPTION } from "@/features/topics/format";
import { TopicsContent } from "@/features/topics/topics-content";
import { TopicsNotConfigured } from "@/features/topics/topics-not-configured";
import { TopicsSkeleton } from "@/features/topics/topics-skeleton";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Topics" };

// Without Supabase env: static empty state (route stays ○). With env: the session and ?status= /
// ?brand= / ?page= are read inside <Suspense>, so the header stays in the static shell.
const TopicsPage = ({ searchParams }: PageProps<"/topics">) => (
  <>
    <PageHeader title="Topics" description={TOPICS_DESCRIPTION} />
    {isSupabaseConfigured() ? (
      <Suspense fallback={<TopicsSkeleton />}>
        <TopicsContent searchParams={searchParams} />
      </Suspense>
    ) : (
      <TopicsNotConfigured />
    )}
  </>
);

export default TopicsPage;
