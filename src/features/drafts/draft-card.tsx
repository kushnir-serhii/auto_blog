import Link from "next/link";
import { CircleAlertIcon } from "lucide-react";
import { draftHref } from "@/features/blog/topic-blog-state";
import { DraftStatusBadge } from "@/features/drafts/draft-status-badge";
import { formatWordCount, intentLabel, UNTITLED_DRAFT } from "@/features/drafts/format";
import { formatExactUtc, formatRelativeDate } from "@/features/topics/format";
import type { DraftListItem } from "@/lib/db/drafts";

type DraftCardProps = {
  draft: DraftListItem;
  // Server time of the render, so relative dates match between server and client.
  now: number;
};

// One draft in the queue: status, brand and date, title (the whole card opens the draft), topic,
// length; a failed write or regenerate shows its error.
export const DraftCard = ({ draft, now }: DraftCardProps) => {
  const date = draft.status === "published" && draft.publishedAt ? draft.publishedAt : draft.updatedAt;
  const dateLabel = draft.status === "published" ? "Published" : "Updated";
  const words = formatWordCount(draft.wordCount);
  const title = draft.title.trim() || (draft.status === "generating" ? "Writing the article…" : UNTITLED_DRAFT);
  const error = draft.status === "failed" || draft.status === "pending_review" ? draft.error : null;

  return (
    <li className="relative flex min-w-0 flex-col gap-2 rounded-xl bg-card p-4 text-sm text-card-foreground ring-1 ring-foreground/10 transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted/40">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <DraftStatusBadge status={draft.status} />
        <span className="min-w-0 truncate font-medium text-foreground">{draft.brandName}</span>
        <span aria-hidden>·</span>
        <span>
          {dateLabel}{" "}
          <time dateTime={date} title={formatExactUtc(date)} className="tabular-nums">
            {formatRelativeDate(date, now)}
          </time>
        </span>
      </div>
      <h2 className="font-heading text-base leading-snug font-semibold wrap-anywhere">
        <Link
          href={draftHref(draft.id)}
          className="outline-none after:absolute after:inset-0 after:rounded-xl after:content-['']"
        >
          {title}
        </Link>
      </h2>
      <p className="min-w-0 text-muted-foreground wrap-anywhere">
        <span className="sr-only">Topic: </span>
        {draft.topicTitle}
      </p>
      {words || draft.intent ? (
        <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
          {words ? <span className="tabular-nums">{words}</span> : null}
          {words && draft.intent ? <span aria-hidden>·</span> : null}
          {draft.intent ? <span>{intentLabel(draft.intent)}</span> : null}
        </p>
      ) : null}
      {error ? (
        <p className="flex items-start gap-2 text-sm text-destructive">
          <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="line-clamp-2 min-w-0 wrap-anywhere">
            {draft.status === "pending_review" ? "Last regenerate failed. The previous draft is kept." : error}
          </span>
        </p>
      ) : null}
    </li>
  );
};
