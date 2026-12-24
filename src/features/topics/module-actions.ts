import { AVAILABLE_MODULES, isModuleAvailable } from "@/features/brands/modules";
import type { BrandModule, ModuleKey } from "@/lib/db/brands";

// Module actions on a topic card (006 slot; 007 adds Blog, 008 Instagram). Pure: no server-only imports.

export type TopicModuleAction = { module: ModuleKey; label: string };

// Modules that start from a topic, in card order. Images and video run on drafts, not topics.
const TOPIC_MODULE_ACTIONS: readonly TopicModuleAction[] = [
  { module: "deep_research", label: "Research" },
  { module: "blog_writer", label: "Blog draft" },
  { module: "ig_post", label: "Instagram post" },
  { module: "threads_post", label: "Threads post" },
];

// Actions for modules the brand has on AND that are built (AVAILABLE_MODULES). Empty until 007.
export const topicModuleActions = (
  brandModules: readonly BrandModule[],
  available: readonly ModuleKey[] = AVAILABLE_MODULES,
): TopicModuleAction[] =>
  TOPIC_MODULE_ACTIONS.filter(
    (action) =>
      isModuleAvailable(action.module, available) &&
      brandModules.some((item) => item.module === action.module && item.enabled),
  );
