"use client";

import { useId } from "react";
import { Badge } from "@/components/ui/badge";
import { TopicBlogStatus } from "@/features/blog/topic-blog-status";
import type { TopicLiveDraftView } from "@/features/blog/topic-blog-state";
import { useBlogDraft } from "@/features/blog/use-blog-draft";
import { formatExactUtc, formatRelativeDate, formatScore } from "@/features/topics/format";
import type { TopicTab } from "@/features/topics/format";
import { topicCardId } from "@/features/topics/inbox-state";
import type { TopicModuleAction } from "@/features/topics/module-actions";
import { TopicModuleActions } from "@/features/topics/topic-module-actions";
import { TopicSources } from "@/features/topics/topic-sources";
import { TopicTriageActions } from "@/features/topics/topic-triage-actions";
import type { InboxTopic } from "@/lib/db/topics-inbox";

type TopicCardProps = {
  topic: InboxTopic;
  tab: TopicTab;
  // Server time of the render, so the relative date matches between server and client.
  now: number;
  moduleActions: readonly TopicModuleAction[];
  // The topic's live blog draft, if any (generating → "Writing…", otherwise "Open draft").
  liveDraft: TopicLiveDraftView | null;
  onMove: (to: TopicTab) => void;
  onDraftReady: (draftId: string) => void;
};

// One topic: meta line (brand · date · score), title and angle (both wrap), sources, actions and the
// Blog draft status. Save / Skip are off while a draft is being written.
export const TopicCard = ({ topic, tab, now, moduleActions, liveDraft, onMove, onDraftReady }: TopicCardProps) => {
  const titleId = useId();
  const blog = useBlogDraft({ topicId: topic.id, live: liveDraft, onReady: onDraftReady });

  return (
    <li
      id={topicCardId(topic.id)}
      tabIndex={-1}
      aria-labelledby={titleId}
      aria-busy={blog.busy || undefined}
      className="flex min-w-0 flex-col gap-3 rounded-xl bg-card p-4 text-sm text-card-foreground ring-1 ring-foreground/10 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="min-w-0 truncate font-medium text-foreground">{topic.brandName}</span>
          <span aria-hidden>·</span>
          <time dateTime={topic.createdAt} title={formatExactUtc(topic.createdAt)} className="tabular-nums">
            {formatRelativeDate(topic.createdAt, now)}
          </time>
        </p>
        {topic.score === null ? null : (
          <Badge variant="secondary" className="tabular-nums" title="Scout score, 0 to 1">
            <span className="sr-only">Score </span>
            {formatScore(topic.score)}
          </Badge>
        )}
      </div>
      <div className="min-w-0 space-y-1">
        <h2 id={titleId} className="font-heading text-base leading-snug font-semibold wrap-anywhere">
          {topic.title}
        </h2>
        {topic.angle ? <p className="wrap-anywhere text-muted-foreground">{topic.angle}</p> : null}
      </div>
      <TopicSources sources={topic.sources} />
      <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
        <TopicTriageActions tab={tab} describedBy={titleId} disabled={blog.busy} onMove={onMove} />
        <TopicModuleActions actions={moduleActions} describedBy={titleId} blog={blog} showBlog={liveDraft !== null} />
      </div>
      <TopicBlogStatus blog={blog} describedBy={titleId} />
    </li>
  );
};
