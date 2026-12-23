import { cadenceLabel, languageLabel } from "@/features/brands/schemas";
import type { BrandLanguage } from "@/features/brands/schemas";
import { formatRunHour } from "@/features/scout/schedule-time";
import type { ModuleKey, ScheduleSummary } from "@/lib/db/brands";

// Labels for the brands pages. Pure: no server-only imports (types only from the data layer).

const MODULE_LABELS: Record<ModuleKey, string> = {
  deep_research: "Deep research",
  blog_writer: "Blog writer",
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

// "Daily 09:00 Europe/Kyiv", "Every 12 hours from 09:00 Europe/Kyiv", "Manual only", "Custom schedule".
const formatCadence = (schedule: ScheduleSummary): string => {
  const { preset, runHour, timezone } = schedule;
  if (preset === "manual") return cadenceLabel(preset);
  if (preset === null || runHour === null) return "Custom schedule";
  const time = `${formatRunHour(runHour)} ${timezone}`;
  return preset === "daily_0700" ? `${cadenceLabel(preset)} ${time}` : `${cadenceLabel(preset)} from ${time}`;
};

// "Daily 09:00 Europe/Kyiv · 8 sources", "Manual only · 8 sources", "No schedule".
export const formatScheduleLine = (schedule: ScheduleSummary | null): string =>
  schedule ? `${formatCadence(schedule)} · ${formatSourceCount(schedule.sourceCount)}` : "No schedule";

export const BRANDS_PATH = "/brands";
export const NEW_BRAND_PATH = "/brands/new";

export const brandHref = (id: string): string => `${BRANDS_PATH}/${id}`;
