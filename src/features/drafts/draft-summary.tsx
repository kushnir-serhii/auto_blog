import { Badge } from "@/components/ui/badge";
import type { StoredDraftContent } from "@/features/blog/draft-schema";
import { formatWordCount, intentLabel, quizCtaLabel } from "@/features/drafts/format";

type DraftSummaryProps = {
  content: StoredDraftContent;
};

const MISSING = "Not set";

// The frontmatter the post gets (besides the title): description, slug, tags, quiz teaser, and the
// writer's intent and length.
export const DraftSummary = ({ content }: DraftSummaryProps) => {
  const words = formatWordCount(content.wordCount);
  return (
    <section aria-labelledby="draft-summary-heading" className="rounded-xl bg-card p-4 text-sm ring-1 ring-foreground/10">
      <h2 id="draft-summary-heading" className="font-heading text-base font-semibold">
        Post details
      </h2>
      <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]">
        <dt className="font-medium text-muted-foreground">Description</dt>
        <dd className="min-w-0 wrap-anywhere">{content.description || MISSING}</dd>
        <dt className="font-medium text-muted-foreground">Slug</dt>
        <dd className="min-w-0 font-mono text-sm wrap-anywhere">{content.slug || MISSING}</dd>
        <dt className="font-medium text-muted-foreground">Tags</dt>
        <dd className="min-w-0">
          {content.tags.length === 0 ? (
            MISSING
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {content.tags.map((tag) => (
                <li key={tag}>
                  <Badge variant="secondary" className="h-auto max-w-full whitespace-normal wrap-anywhere">
                    {tag}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </dd>
        <dt className="font-medium text-muted-foreground">Quiz teaser</dt>
        <dd>{quizCtaLabel(content.quizCta)}</dd>
        <dt className="font-medium text-muted-foreground">Length</dt>
        <dd className="tabular-nums">
          {[words, content.intent ? intentLabel(content.intent) : null].filter(Boolean).join(" · ") || MISSING}
        </dd>
      </dl>
    </section>
  );
};
