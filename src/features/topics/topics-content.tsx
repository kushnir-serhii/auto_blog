import { TopicsBrandFilter } from "@/features/topics/topics-brand-filter";
import { TopicsBrandNotFound } from "@/features/topics/topics-brand-not-found";
import { TopicsEmpty } from "@/features/topics/topics-empty";
import { TopicsError } from "@/features/topics/topics-error";
import { TopicsInbox } from "@/features/topics/topics-inbox";
import { TopicsNoBrands } from "@/features/topics/topics-no-brands";
import { TopicsNotConfigured } from "@/features/topics/topics-not-configured";
import { TopicsPagination } from "@/features/topics/topics-pagination";
import { TopicsRetryButton } from "@/features/topics/topics-retry-button";
import { TopicsSearchPanel } from "@/features/topics/topics-search-panel";
import { TopicsStatusTabs } from "@/features/topics/topics-status-tabs";
import { defaultSearchBrandId, parseTopicsParams, requestTime } from "@/features/topics/format";
import { topicModuleActions } from "@/features/topics/module-actions";
import type { TopicModuleAction } from "@/features/topics/module-actions";
import type { TopicLiveDraftView } from "@/features/blog/topic-blog-state";
import { listBrands } from "@/lib/db/brands";
import { listLiveDraftsForTopics } from "@/lib/db/drafts";
import { countInboxTopics, listInboxTopics } from "@/lib/db/topics-inbox";

type TopicsContentProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Request-time (session cookie + ?status= / ?brand= / ?page=): render inside <Suspense>.
export const TopicsContent = async ({ searchParams }: TopicsContentProps) => {
  const params = parseTopicsParams(await searchParams);
  const [brands, counts, list] = await Promise.all([
    listBrands(),
    countInboxTopics({ brandId: params.brandId }),
    listInboxTopics({ status: params.status, brandId: params.brandId, page: params.page }),
  ]);

  const results = [brands, counts, list];
  if (results.some((result) => result.status === "not_configured")) return <TopicsNotConfigured />;
  const failed = results.find((result) => result.status === "error");
  if (failed?.status === "error") return <TopicsError message={failed.message} action={<TopicsRetryButton />} />;
  // listBrands never returns not_found; read it as "no brands".
  if (brands.status !== "ok" || brands.brands.length === 0) return <TopicsNoBrands />;
  if (counts.status !== "ok" || list.status !== "ok") return <TopicsBrandNotFound status={params.status} />;

  // Live blog drafts for this page (one query). On failure the cards show Blog draft; a start is then
  // refused with a link to the existing draft, so nothing is lost.
  const live = await listLiveDraftsForTopics(list.topics.map((topic) => topic.id));
  const liveDrafts: Record<string, TopicLiveDraftView> = live.status === "ok" ? live.drafts : {};

  // Read once per request, after the data reads (request-time), and passed down so the relative dates
  // match between the server render and hydration.
  const now = requestTime();
  const brandIds = brands.brands.map((brand) => brand.id);
  const filtered = brands.brands.find((brand) => brand.id === params.brandId) ?? null;
  const moduleActions: Record<string, readonly TopicModuleAction[]> = Object.fromEntries(
    brands.brands.map((brand) => [
      brand.id,
      topicModuleActions(brand.enabledModules.map((module) => ({ module, enabled: true }))),
    ]),
  );
  const showFilter = brands.brands.length > 1 || filtered !== null;
  const searchBrands = brands.brands.map(({ id, name, schedule }) => ({ id, name, sourceCount: schedule?.sourceCount ?? 0 }));
  const searchBrandId = defaultSearchBrandId(params.brandId, brandIds);

  return (
    <div className="flex flex-col gap-4">
      <TopicsSearchPanel brands={searchBrands} defaultBrandId={searchBrandId} view={params} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <TopicsStatusTabs active={params.status} brandId={params.brandId} counts={counts.counts} />
        {showFilter ? (
          <TopicsBrandFilter
            status={params.status}
            brandId={params.brandId}
            brands={brands.brands.map(({ id, name }) => ({ id, name }))}
          />
        ) : null}
      </div>
      <TopicsInbox
        // A new tab, brand or page starts with a fresh list and no pending Undo.
        key={`${params.status}:${params.brandId ?? ""}:${params.page}`}
        tab={params.status}
        topics={list.topics}
        now={now}
        moduleActions={moduleActions}
        liveDrafts={liveDrafts}
        empty={
          <TopicsEmpty
            tab={params.status}
            brand={filtered ? { id: filtered.id, name: filtered.name } : null}
          />
        }
        pagination={
          <TopicsPagination
            status={params.status}
            brandId={params.brandId}
            page={list.page}
            pageCount={list.pageCount}
          />
        }
      />
    </div>
  );
};
