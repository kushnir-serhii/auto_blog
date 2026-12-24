import { DraftCard } from "@/features/drafts/draft-card";
import { DraftsBrandFilter } from "@/features/drafts/drafts-brand-filter";
import { DraftsBrandNotFound } from "@/features/drafts/drafts-brand-not-found";
import { DraftsEmpty } from "@/features/drafts/drafts-empty";
import { DraftsError } from "@/features/drafts/drafts-error";
import { DraftsListRefresher } from "@/features/drafts/drafts-list-refresher";
import { DraftsNotConfigured } from "@/features/drafts/drafts-not-configured";
import { DraftsPagination } from "@/features/drafts/drafts-pagination";
import { DraftsRetryButton } from "@/features/drafts/drafts-retry-button";
import { DraftsTabs } from "@/features/drafts/drafts-tabs";
import { DRAFT_TAB_STATUSES, parseDraftsParams } from "@/features/drafts/format";
import { requestTime } from "@/features/topics/format";
import { listBrands } from "@/lib/db/brands";
import { countDrafts, listDrafts } from "@/lib/db/drafts";

type DraftsContentProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Request-time (session cookie + ?tab= / ?brand= / ?page=): render inside <Suspense>.
export const DraftsContent = async ({ searchParams }: DraftsContentProps) => {
  const params = parseDraftsParams(await searchParams);
  const [brands, counts, list] = await Promise.all([
    listBrands(),
    countDrafts({ brandId: params.brandId }),
    listDrafts({ status: DRAFT_TAB_STATUSES[params.tab], brandId: params.brandId, page: params.page }),
  ]);

  const results = [brands, counts, list];
  if (results.some((result) => result.status === "not_configured")) return <DraftsNotConfigured />;
  const failed = results.find((result) => result.status === "error");
  if (failed?.status === "error") {
    return <DraftsError title="Drafts didn't load" message={failed.message} action={<DraftsRetryButton />} />;
  }
  if (counts.status !== "ok" || list.status !== "ok") return <DraftsBrandNotFound tab={params.tab} />;

  const brandList = brands.status === "ok" ? brands.brands.map(({ id, name }) => ({ id, name })) : [];
  const filtered = brandList.find((brand) => brand.id === params.brandId) ?? null;
  const showFilter = brandList.length > 1 || filtered !== null;
  const generatingIds = list.drafts.filter((draft) => draft.status === "generating").map((draft) => draft.id);
  // Read once per request, after the data reads (request-time).
  const now = requestTime();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <DraftsTabs active={params.tab} brandId={params.brandId} counts={counts.counts} />
        {showFilter ? <DraftsBrandFilter tab={params.tab} brandId={params.brandId} brands={brandList} /> : null}
      </div>
      <section aria-label="Drafts" className="flex flex-col gap-4">
        {list.drafts.length === 0 ? (
          <DraftsEmpty tab={params.tab} brand={filtered} />
        ) : (
          <ul className="flex flex-col gap-3">
            {list.drafts.map((draft) => (
              <DraftCard key={draft.id} draft={draft} now={now} />
            ))}
          </ul>
        )}
        <DraftsPagination tab={params.tab} brandId={params.brandId} page={list.page} pageCount={list.pageCount} />
      </section>
      <DraftsListRefresher generatingIds={generatingIds} />
    </div>
  );
};
