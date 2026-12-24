import { DraftStatusBadge } from "@/features/drafts/draft-status-badge";
import { formatExactUtc, formatRelativeDate } from "@/features/topics/format";
import type { DraftDetail } from "@/lib/db/drafts";

type DraftMetaProps = {
  draft: DraftDetail;
  now: number;
};

// Status, brand, topic and last change under the title.
export const DraftMeta = ({ draft, now }: DraftMetaProps) => {
  const date = draft.status === "published" && draft.publishedAt ? draft.publishedAt : draft.updatedAt;
  return (
    <div className="mt-1 flex min-w-0 flex-col gap-1.5 text-sm text-muted-foreground">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <DraftStatusBadge status={draft.status} />
        <span className="font-medium text-foreground">{draft.brandName}</span>
        <span aria-hidden>·</span>
        <span>
          {draft.status === "published" ? "Published" : "Updated"}{" "}
          <time dateTime={date} title={formatExactUtc(date)} className="tabular-nums">
            {formatRelativeDate(date, now)}
          </time>
        </span>
      </p>
      <p className="min-w-0 wrap-anywhere">
        <span className="font-medium">Topic:</span> {draft.topicTitle}
      </p>
    </div>
  );
};
