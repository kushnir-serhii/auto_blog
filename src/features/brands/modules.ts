import type { ModuleKey } from "@/lib/db/brands";

// Optional modules on the brand page. Pure: no server-only imports (types only from the data layer).

// Modules that are built and can be switched on. Each module's spec adds its key here
// (007: blog_writer; 008: ig_post); the rest are listed but disabled with "Coming later".
export const AVAILABLE_MODULES: readonly ModuleKey[] = ["blog_writer"];

export const isModuleAvailable = (module: ModuleKey, available: readonly ModuleKey[] = AVAILABLE_MODULES): boolean =>
  available.includes(module);

// One line each, from docs/product.md → Optional modules.
const MODULE_DESCRIPTIONS: Record<ModuleKey, string> = {
  deep_research: "Researches a topic with web search and writes a structured brief.",
  blog_writer: "Writes a blog article with SEO and commits it to the site repo after you approve.",
  ig_post: "Writes the caption, hashtags and carousel script, then publishes after you approve.",
  image_gen: "Makes covers and carousel slides.",
  video_gen: "Makes short Reels from templates, with optional AI b-roll.",
  threads_post: "Posts to Threads.",
};

export const moduleDescription = (module: ModuleKey): string => MODULE_DESCRIPTIONS[module];
