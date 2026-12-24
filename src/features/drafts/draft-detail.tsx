import { BLOG_NOTE_MAX } from "@/features/blog/blog-prompt";
import { BLOG_EST_COINS } from "@/features/blog/write-blog-draft";
import { toDraftFormValues } from "@/features/drafts/draft-form-state";
import { DraftFaqList } from "@/features/drafts/draft-faq-list";
import { DraftMeta } from "@/features/drafts/draft-meta";
import { DraftPageHeader } from "@/features/drafts/draft-page-header";
import { DraftPreview } from "@/features/drafts/draft-preview";
import { DraftSummary } from "@/features/drafts/draft-summary";
import { DraftWorkspace } from "@/features/drafts/draft-workspace";
import { draftsHref, tabOfStatus, UNTITLED_DRAFT } from "@/features/drafts/format";
import { formatExactUtc } from "@/features/topics/format";
import type { DraftDetail as DraftDetailValue } from "@/lib/db/drafts";

type DraftDetailProps = {
  draft: DraftDetailValue;
  now: number;
};

const SHORT_SHA = 7;

const publishedLabel = (draft: DraftDetailValue): string | null => {
  if (draft.status !== "published") return null;
  const parts = [draft.publishedAt ? `Published ${formatExactUtc(draft.publishedAt)}` : "Published"];
  if (draft.publishedRef) parts.push(`commit ${draft.publishedRef.slice(0, SHORT_SHA)}`);
  return `${parts.join(" · ")}.`;
};

// The draft page: title and meta, then the interactive workspace around the server-rendered post
// details, article preview and FAQ.
export const DraftDetail = ({ draft, now }: DraftDetailProps) => {
  const { content } = draft;
  const hasContent = content.body.trim() !== "" || content.title.trim() !== "";
  const title = content.title.trim() || (draft.status === "generating" ? "Writing the article…" : UNTITLED_DRAFT);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <DraftPageHeader title={title} backHref={draftsHref({ tab: tabOfStatus(draft.status) })}>
        <DraftMeta draft={draft} now={now} />
      </DraftPageHeader>
      <DraftWorkspace
        draftId={draft.id}
        status={draft.status}
        error={draft.error}
        formValues={toDraftFormValues(content)}
        hasContent={hasContent}
        publishedLabel={publishedLabel(draft)}
        estimateCoins={BLOG_EST_COINS}
        noteMax={BLOG_NOTE_MAX}
      >
        <DraftSummary content={content} />
        <section
          aria-label="Article preview"
          className="min-w-0 rounded-xl bg-card px-4 py-5 ring-1 ring-foreground/10 sm:px-6 sm:py-6"
        >
          <p className="mb-4 text-xs font-medium tracking-wide text-muted-foreground uppercase">Preview</p>
          {content.body.trim() ? (
            <DraftPreview body={content.body} />
          ) : (
            <p className="text-sm text-muted-foreground">The article is empty.</p>
          )}
        </section>
        <DraftFaqList faq={content.faq} />
      </DraftWorkspace>
    </div>
  );
};
