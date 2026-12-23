import { z } from "zod";
import { DEDUPE_STRATEGY_IDS, DEFAULT_DEDUPE_STRATEGY } from "@/features/scout/strategies";
import { DEFAULT_TIME_ZONE, SCHEDULE_CADENCES, isValidTimeZone, parseScheduleCron, scheduleCron } from "@/features/scout/schedule-time";
import type { ScheduleCadence } from "@/features/scout/schedule-time";

// Shared brand / schedule schemas: server actions (003), data access (src/lib/db/brands.ts) and the
// Topic Scout (004) all validate with these. No server-only imports: client forms reuse this file.
// Messages are shown in the UI as they are.

export const BRAND_LANGUAGES = ["en", "uk"] as const;
export type BrandLanguage = (typeof BRAND_LANGUAGES)[number];

export const BRAND_NAME_MAX = 80;
export const NICHE_PROMPT_MAX = 4_000;
export const VOICE_PROMPT_MAX = 2_000;
export const SOURCES_PER_LIST_MAX = 20;
export const SOURCE_URL_MAX = 2_000;
export const SEARCH_QUERY_MAX = 200;

const LANGUAGE_LABELS: Record<BrandLanguage, string> = { en: "English", uk: "Ukrainian" };
export const languageLabel = (language: BrandLanguage): string => LANGUAGE_LABELS[language];

const isBrandLanguage = (value: string): value is BrandLanguage => BRAND_LANGUAGES.some((language) => language === value);

// Known languages only, in BRAND_LANGUAGES order (for reading `brands.languages`).
export const toBrandLanguages = (values: readonly string[]): BrandLanguage[] =>
  BRAND_LANGUAGES.filter((language) => values.includes(language));

// Brand form --------------------------------------------------------------------------------------------

export const brandFormSchema = z.object({
  name: z
    .string({ error: "Enter a brand name." })
    .trim()
    .min(1, "Enter a brand name.")
    .max(BRAND_NAME_MAX, `Keep the name to ${BRAND_NAME_MAX} characters or fewer.`),
  nichePrompt: z
    .string({ error: "Describe the niche the scout should look for." })
    .trim()
    .min(1, "Describe the niche the scout should look for.")
    .max(NICHE_PROMPT_MAX, `Keep the niche prompt to ${NICHE_PROMPT_MAX} characters or fewer.`),
  // Optional: blank becomes null.
  voicePrompt: z
    .string()
    .trim()
    .max(VOICE_PROMPT_MAX, `Keep the voice prompt to ${VOICE_PROMPT_MAX} characters or fewer.`)
    .nullish()
    .transform((value) => (value ? value : null)),
  languages: z
    .array(z.string(), { error: "Pick at least one language." })
    .transform((values, ctx) => {
      const unknown = values.filter((value) => !isBrandLanguage(value));
      if (unknown.length > 0) {
        ctx.addIssue({ code: "custom", message: "Pick English and / or Ukrainian." });
        return z.NEVER;
      }
      // Deduplicated, in a stable order.
      return toBrandLanguages(values);
    })
    .refine((values) => values.length > 0, "Pick at least one language."),
});

export type BrandFormInput = z.input<typeof brandFormSchema>;
export type BrandForm = z.output<typeof brandFormSchema>;

// Sources -----------------------------------------------------------------------------------------------

export const SOURCE_KINDS = ["rss", "subreddits", "queries"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

const SOURCE_LABELS: Record<SourceKind, { many: string; one: string }> = {
  rss: { many: "RSS feeds", one: "feed" },
  subreddits: { many: "subreddits", one: "subreddit" },
  queries: { many: "search queries", one: "query" },
};

const isHttpUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
  } catch {
    return false;
  }
};

// Reddit names: letters, digits and underscores, 2–21 characters, not starting with "_".
const SUBREDDIT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_]{1,20}$/;
const SUBREDDIT_PREFIX = /^\/?r\//i;

const rssUrlSchema = z
  .string()
  .trim()
  .min(1, "Remove the empty feed row or fill it in.")
  .max(SOURCE_URL_MAX, `Feed URLs can be at most ${SOURCE_URL_MAX} characters.`)
  .refine(isHttpUrl, { error: (issue) => `"${String(issue.input)}" isn't a valid http(s) URL.` });

const subredditSchema = z
  .string()
  .trim()
  .min(1, "Remove the empty subreddit row or fill it in.")
  .superRefine((value, ctx) => {
    if (SUBREDDIT_PREFIX.test(value)) {
      const bare = value.replace(SUBREDDIT_PREFIX, "");
      ctx.addIssue({
        code: "custom",
        message: `Write the subreddit name without "r/" (e.g. "${bare || "Anxiety"}").`,
      });
      return;
    }
    if (!SUBREDDIT_PATTERN.test(value)) {
      ctx.addIssue({
        code: "custom",
        message: `"${value}" isn't a subreddit name: use 2–21 letters, digits or underscores.`,
      });
    }
  });

const querySchema = z
  .string()
  .trim()
  .min(1, "Remove the empty query row or fill it in.")
  .max(SEARCH_QUERY_MAX, `Search queries can be at most ${SEARCH_QUERY_MAX} characters.`);

// A source list: ≤ 20 items, each trimmed and valid, no duplicates (case-insensitive except URLs'
// paths). Duplicate issues point at the repeated row.
const sourceList = (kind: SourceKind, item: z.ZodType<string>, key: (value: string) => string) => {
  const label = SOURCE_LABELS[kind];
  return z
    .array(item)
    .max(SOURCES_PER_LIST_MAX, `Use at most ${SOURCES_PER_LIST_MAX} ${label.many}.`)
    .superRefine((values, ctx) => {
      const seen = new Set<string>();
      values.forEach((value, index) => {
        const normalized = key(value);
        if (seen.has(normalized)) {
          ctx.addIssue({ code: "custom", path: [index], message: `This ${label.one} is already in the list.` });
        }
        seen.add(normalized);
      });
    })
    .default([]);
};

const urlKey = (value: string): string => {
  try {
    const url = new URL(value);
    // Scheme and host are case-insensitive; the path is not.
    return `${url.protocol}//${url.host.toLowerCase()}${url.pathname}${url.search}`;
  } catch {
    return value;
  }
};

export const sourcesSchema = z.object({
  rss: sourceList("rss", rssUrlSchema, urlKey),
  subreddits: sourceList("subreddits", subredditSchema, (value) => value.toLowerCase()),
  queries: sourceList("queries", querySchema, (value) => value.toLowerCase()),
});

export type SourcesInput = z.input<typeof sourcesSchema>;
export type Sources = z.output<typeof sourcesSchema>;

export const EMPTY_SOURCES: Sources = { rss: [], subreddits: [], queries: [] };

export const countSources = (sources: Sources): number =>
  sources.rss.length + sources.subreddits.length + sources.queries.length;

// Lenient read of a stored `scout_schedules.sources` value: keeps the string items of each list and
// drops anything else, so a hand-edited row still renders. Writes always go through sourcesSchema.
const storedList = z
  .array(z.unknown())
  .catch([])
  .transform((items) => items.filter((item): item is string => typeof item === "string"));

const storedSourcesSchema = z
  .object({ rss: storedList.optional(), subreddits: storedList.optional(), queries: storedList.optional() })
  .catch({});

export const readStoredSources = (value: unknown): Sources => {
  const parsed = storedSourcesSchema.parse(value);
  return { rss: parsed.rss ?? [], subreddits: parsed.subreddits ?? [], queries: parsed.queries ?? [] };
};

// Cadence presets ---------------------------------------------------------------------------------------
// Stored in `scout_schedules.cron`: pre-004 rows as UTC preset crons (`0 7 * * *`, `0 */12 * * *`,
// `0 */6 * * *`); since 004 the cron is generated by scheduleCron() in the schedule's local hours and
// run times come from `run_hour` / `timezone` (src/features/scout/schedule-time.ts). `daily_0700` stays
// the stored key for "daily" (its hour is the run hour now). "manual" means the schedule is off
// (active = false); its row keeps MANUAL_PLACEHOLDER_CRON because cron is not null / not blank. So the
// preset of a row is derived from both columns: scheduleToPreset({ cron, active }). No custom cron in MVP.

export const CADENCE_PRESET_KEYS = ["manual", ...SCHEDULE_CADENCES] as const;
export type CadencePreset = (typeof CADENCE_PRESET_KEYS)[number];
export type RunningCadencePreset = ScheduleCadence;

// `cron` = the pre-004 UTC cron of the preset (rows saved before 004 still hold it).
export const CADENCE_PRESETS: Readonly<Record<CadencePreset, { cron: string | null; label: string }>> = {
  manual: { cron: null, label: "Manual only" },
  daily_0700: { cron: "0 7 * * *", label: "Daily" },
  every_12h: { cron: "0 */12 * * *", label: "Every 12 hours" },
  every_6h: { cron: "0 */6 * * *", label: "Every 6 hours" },
};

// Placeholder cron for an inactive ("manual") schedule; also used by the create_brand SQL function.
export const MANUAL_PLACEHOLDER_CRON = "0 7 * * *";

// Run hour a new schedule starts on (the hour of the old daily preset).
export const DEFAULT_RUN_HOUR = 7;

export const cadenceLabel = (preset: CadencePreset): string => CADENCE_PRESETS[preset].label;

export const presetToCron = (preset: CadencePreset): string => CADENCE_PRESETS[preset].cron ?? MANUAL_PLACEHOLDER_CRON;

// The running preset for a cron string: generated crons (`0 9,21 * * *`) and the pre-004 preset crons;
// null for anything else.
export const cronToPreset = (cron: string): RunningCadencePreset | null => parseScheduleCron(cron)?.cadence ?? null;

// Preset for a stored schedule: inactive → "manual"; active with an unknown cron → null.
export const scheduleToPreset = (schedule: { cron: string; active: boolean }): CadencePreset | null =>
  schedule.active ? cronToPreset(schedule.cron) : "manual";

// Schedule form -----------------------------------------------------------------------------------------

export const RUN_HOUR_REQUIRED = "Pick a run time.";
export const TIME_ZONE_INVALID = "Pick a time zone from the list.";

export const scheduleFormSchema = z
  .object({
    preset: z.enum(CADENCE_PRESET_KEYS, { error: "Pick how often the scout runs." }),
    active: z.boolean({ error: "Choose whether the schedule is on." }),
    sources: sourcesSchema,
    // Hour of the (first) run, in `timezone`. Required for a running cadence; kept as sent when manual.
    runHour: z
      .number({ error: RUN_HOUR_REQUIRED })
      .int(RUN_HOUR_REQUIRED)
      .min(0, RUN_HOUR_REQUIRED)
      .max(23, RUN_HOUR_REQUIRED)
      .nullable()
      .default(null),
    timezone: z
      .string({ error: TIME_ZONE_INVALID })
      .trim()
      .refine(isValidTimeZone, TIME_ZONE_INVALID)
      .default(DEFAULT_TIME_ZONE),
    // Applies to scheduled runs and Search now alike.
    dedupe: z.enum(DEDUPE_STRATEGY_IDS, { error: "Pick a duplicate check from the list." }).default(DEFAULT_DEDUPE_STRATEGY),
  })
  .superRefine((schedule, ctx) => {
    if (schedule.preset === "manual" && schedule.active) {
      ctx.addIssue({
        code: "custom",
        path: ["preset"],
        message: "Pick a cadence to turn the schedule on, or switch it off for manual runs.",
      });
    }
    if (schedule.preset !== "manual" && schedule.runHour === null) {
      ctx.addIssue({ code: "custom", path: ["runHour"], message: RUN_HOUR_REQUIRED });
    }
    if (schedule.active && countSources(schedule.sources) === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["sources"],
        message: "Add at least one RSS feed, subreddit or search query to turn the schedule on.",
      });
    }
  });

export type ScheduleFormInput = z.input<typeof scheduleFormSchema>;
export type ScheduleForm = z.output<typeof scheduleFormSchema>;

export type ScheduleRow = {
  cron: string;
  active: boolean;
  sources: Sources;
  run_hour: number | null;
  timezone: string;
  dedupe: ScheduleForm["dedupe"];
};

// Columns to write for a validated schedule form. Running presets get a generated cron in local hours;
// manual keeps the placeholder (the schema guarantees a run hour for running presets).
export const scheduleFormToRow = (form: ScheduleForm): ScheduleRow => ({
  cron: form.preset !== "manual" && form.runHour !== null ? scheduleCron(form.preset, form.runHour) : presetToCron(form.preset),
  active: form.active,
  sources: form.sources,
  run_hour: form.runHour,
  timezone: form.timezone,
  dedupe: form.dedupe,
});

// Issues --------------------------------------------------------------------------------------------------

export type FieldIssue = { path: string; message: string };

// Flat, UI-friendly issues: path like "sources.rss.2" (row 3 of the RSS list) or "name".
export const toFieldIssues = (error: z.ZodError): FieldIssue[] =>
  error.issues.map((issue) => ({ path: issue.path.map(String).join("."), message: issue.message }));
