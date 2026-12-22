import { cadenceLabel, languageLabel } from "@/features/brands/schemas";
import type { BrandLanguage } from "@/features/brands/schemas";
import type { ModuleKey, ScheduleSummary } from "@/lib/db/brands";

// Labels for the brands pages. Pure: no server-only imports (types only from the data layer).

const MODULE_LABELS: Record<ModuleKey, string> = {
  deep_research: "Deep research",
  blog_writer: "Blog",
  ig_post: "Instagram",
  image_gen: "Images",
  video_gen: "Video",
  threads_post: "Threads",
};

export const moduleLabel = (module: ModuleKey): string => MODULE_LABELS[module];

// "en" → "EN" for badges; the full name goes in the tooltip / accessible name.
export const languageCode = (language: BrandLanguage): string => language.toUpperCase();
export const languageName = (language: BrandLanguage): string => languageLabel(language);

export const formatSourceCount = (count: number): string =>
  count === 0 ? "No sources" : `${count} ${count === 1 ? "source" : "sources"}`;

// "Daily 07:00 UTC · 8 sources", "Manual only · 8 sources", "No schedule".
export const formatScheduleLine = (schedule: ScheduleSummary | null): string => {
  if (!schedule) return "No schedule";
  const cadence = schedule.preset ? cadenceLabel(schedule.preset) : "Custom schedule";
  return `${cadence} · ${formatSourceCount(schedule.sourceCount)}`;
};

export const BRANDS_PATH = "/brands";
export const NEW_BRAND_PATH = "/brands/new";

export const brandHref = (id: string): string => `${BRANDS_PATH}/${id}`;
