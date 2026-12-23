import Link from "next/link";
import { FileTextIcon, Loader2Icon, PenLineIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { draftHref, TOPIC_BLOG_MESSAGES } from "@/features/blog/topic-blog-state";
import type { BlogDraftControl } from "@/features/blog/use-blog-draft";
import { cn } from "@/lib/utils";

type TopicBlogDraftButtonProps = {
  blog: BlogDraftControl;
  label: string;
  // Id of the card title, so the button reads as "Blog draft, <title>".
  describedBy: string;
};

const WIDTH = "w-full sm:w-auto";

// The Blog draft slot on a topic card: Blog draft → Writing… → Open draft. Failed / refused states
// put their Retry in the status line below (TopicBlogStatus), so this slot is empty then.
export const TopicBlogDraftButton = ({ blog, label, describedBy }: TopicBlogDraftButtonProps) => {
  const { view } = blog;
  switch (view.status) {
    case "idle":
      return (
        <Button type="button" size="sm" variant="secondary" className={WIDTH} aria-describedby={describedBy} onClick={blog.start}>
          <PenLineIcon aria-hidden />
          {label}
        </Button>
      );
    case "writing":
      // aria-disabled (not disabled) keeps keyboard focus on the button while it works.
      return (
        <Button type="button" size="sm" variant="secondary" className={cn(WIDTH, "aria-disabled:opacity-70")} aria-describedby={describedBy} aria-disabled aria-busy>
          <Loader2Icon aria-hidden className="animate-spin" />
          {TOPIC_BLOG_MESSAGES.writing}
        </Button>
      );
    case "ready":
    case "live":
    case "timeout":
      return (
        <Link
          href={view.draftId ? draftHref(view.draftId) : "/drafts"}
          aria-describedby={describedBy}
          className={cn(buttonVariants({ size: "sm", variant: view.status === "ready" ? "default" : "outline" }), WIDTH)}
        >
          <FileTextIcon aria-hidden />
          {view.draftId ? "Open draft" : "Open Drafts"}
        </Link>
      );
    case "failed":
    case "error":
      return null;
    default: {
      const unreachable: never = view;
      return unreachable;
    }
  }
};
