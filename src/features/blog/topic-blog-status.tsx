import { CircleAlertIcon, CircleCheckIcon, Loader2Icon, RotateCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TOPIC_BLOG_MESSAGES } from "@/features/blog/topic-blog-state";
import type { BlogDraftControl } from "@/features/blog/use-blog-draft";

type TopicBlogStatusProps = {
  blog: BlogDraftControl;
  describedBy: string;
};

// Status line under a topic card's actions. Both live regions stay mounted so changes are announced;
// "Draft ready" is announced by the inbox notice (the card leaves the list right after), so it sits
// outside them.
export const TopicBlogStatus = ({ blog, describedBy }: TopicBlogStatusProps) => {
  const { view } = blog;
  return (
    <>
      <div role="alert" className="empty:hidden">
        {view.status === "failed" || view.status === "error" ? (
          <div className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between dark:bg-destructive/10">
            <p className="flex min-w-0 items-start gap-2">
              <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
              <span className="min-w-0 wrap-anywhere">{view.message}</span>
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start sm:self-auto"
              aria-describedby={describedBy}
              onClick={blog.retry}
            >
              <RotateCwIcon aria-hidden />
              Retry
            </Button>
          </div>
        ) : null}
      </div>
      <div role="status" aria-live="polite" className="empty:hidden">
        {view.status === "writing" ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2Icon aria-hidden className="size-4 shrink-0 animate-spin" />
            <span>Writing the blog draft. This can take a few minutes.</span>
          </p>
        ) : null}
        {view.status === "live" && view.message ? (
          <p className="text-sm text-muted-foreground wrap-anywhere">{view.message}</p>
        ) : null}
        {view.status === "timeout" ? <p className="text-sm text-muted-foreground">{TOPIC_BLOG_MESSAGES.stillWriting}</p> : null}
      </div>
      {view.status === "ready" ? (
        <p className="flex items-center gap-2 text-sm">
          <CircleCheckIcon aria-hidden className="size-4 shrink-0 text-accent-foreground" />
          <span>{TOPIC_BLOG_MESSAGES.ready}</span>
        </p>
      ) : null}
    </>
  );
};
