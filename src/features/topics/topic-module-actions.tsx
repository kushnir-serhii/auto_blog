import { TopicBlogDraftButton } from "@/features/blog/topic-blog-draft-button";
import type { BlogDraftControl } from "@/features/blog/use-blog-draft";
import type { TopicModuleAction } from "@/features/topics/module-actions";

type TopicModuleActionsProps = {
  actions: readonly TopicModuleAction[];
  describedBy: string;
  blog: BlogDraftControl;
  // A live draft is shown even when the module was turned off since.
  showBlog: boolean;
};

// Module actions on a topic card. Blog draft is the first one built (007); modules without a
// handler aren't listed (topicModuleActions only returns built modules).
export const TopicModuleActions = ({ actions, describedBy, blog, showBlog }: TopicModuleActionsProps) => {
  const blogAction = actions.find((action) => action.module === "blog_writer");
  if (!blogAction && !showBlog) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <TopicBlogDraftButton blog={blog} label={blogAction?.label ?? "Blog draft"} describedBy={describedBy} />
    </div>
  );
};
