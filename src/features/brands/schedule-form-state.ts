import { CADENCE_PRESET_KEYS, DEFAULT_RUN_HOUR, SOURCE_KINDS, SOURCES_PER_LIST_MAX } from "@/features/brands/schemas";
import type { CadencePreset, FieldIssue, ScheduleFormInput, SourceKind } from "@/features/brands/schemas";
import { DEFAULT_TIME_ZONE, HOURS_PER_DAY, describeRunTimes, formatRunHour } from "@/features/scout/schedule-time";
import { DEFAULT_DEDUPE_STRATEGY } from "@/features/scout/strategies";
import type { DedupeStrategyId } from "@/features/scout/strategies";
import type { BrandSchedule } from "@/lib/db/brands";

// State shared by the schedule form (client) and saveScheduleAction. Pure: no server-only imports.
// The cadence is the only on / off control: "manual" saves active = false, any running preset saves
// active = true. So the form never sends a contradictory pair.

export type ScheduleFormValues = {
  preset: CadencePreset;
  sources: Record<SourceKind, string[]>;
  // Hour of the (first) run in `timezone`; kept while the cadence is manual.
  runHour: number;
  timezone: string;
  dedupe: DedupeStrategyId;
  // Never saved with a run time (no schedule row, or an inactive row with `run_hour` null): the form
  // switches the zone to the browser's after mount. Running rows saved before 004 stay on UTC.
  preferBrowserZone: boolean;
};

export type ScheduleErrors = {
  // Cadence (paths "preset" and "active").
  preset?: string;
  runHour?: string;
  timezone?: string;
  dedupe?: string;
  // Whole schedule, e.g. "add at least one source" (path "sources").
  sources?: string;
  // One list, e.g. over the limit (path "sources.rss").
  lists: Partial<Record<SourceKind, string>>;
  // One row by index (path "sources.rss.2" → rows.rss[2]).
  rows: Record<SourceKind, Record<number, string>>;
};

export type ScheduleFormState =
  | { status: "idle" }
  | { status: "saved"; values: ScheduleFormValues }
  | { status: "error"; message: string; errors: ScheduleErrors };

export const SCHEDULE_NEEDS_FIXING = "Some fields need fixing. Check the marked rows and fields below.";

const MANUAL_HINT = "The schedule is off. The scout runs only when you start it.";

export const CADENCE_OPTIONS: ReadonlyArray<{ preset: CadencePreset; label: string }> = [
  { preset: "manual", label: "Manual only (off)" },
  { preset: "daily_0700", label: "Daily" },
  { preset: "every_12h", label: "Every 12 hours" },
  { preset: "every_6h", label: "Every 6 hours" },
];

// "Runs at 09:00 and 21:00, Europe/Kyiv." / the manual hint.
export const cadenceHint = (preset: CadencePreset, runHour: number, timezone: string): string =>
  preset === "manual" ? MANUAL_HINT : `Runs at ${describeRunTimes(preset, runHour, timezone)}.`;

export const RUN_HOUR_OPTIONS: ReadonlyArray<{ value: number; label: string }> = Array.from(
  { length: HOURS_PER_DAY },
  (_, hour) => ({ value: hour, label: formatRunHour(hour) }),
);

const RUN_HOUR_HINTS: Record<CadencePreset, string> = {
  manual: "",
  daily_0700: "When the daily run starts.",
  every_12h: "The first run of the day; the next one is 12 hours later.",
  every_6h: "The first run of the day; then every 6 hours.",
};

export const runHourHint = (preset: CadencePreset): string => RUN_HOUR_HINTS[preset];

export const TIME_ZONE_HINT = "Run times follow this zone, daylight saving included.";

// The short list of the time-zone select; the browser's zone and the stored one are added if missing.
export const TIME_ZONE_CHOICES = ["UTC", "Europe/Kyiv", "Europe/Warsaw", "Europe/London", "America/New_York"] as const;

const resolvedZone = (zone: string): string | null => {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
};

// A browser zone that is an alias of a listed one (Chromium reports "Europe/Kiev", "Etc/UTC") → the
// listed name, so the list doesn't show the same zone twice. Other zones are returned as they are.
export const toListedTimeZone = (zone: string): string => {
  if (TIME_ZONE_CHOICES.some((choice) => choice === zone)) return zone;
  const resolved = resolvedZone(zone);
  if (resolved === null) return zone;
  return TIME_ZONE_CHOICES.find((choice) => resolvedZone(choice) === resolved) ?? zone;
};

export const timeZoneOptions = (extra: ReadonlyArray<string | null | undefined>): string[] => {
  const options: string[] = [...TIME_ZONE_CHOICES];
  for (const zone of extra) if (zone && !options.includes(zone)) options.push(zone);
  return options;
};

export const DEDUPE_HINT = "Used by scheduled runs and Search now.";

export const SOURCE_LIST_COPY: Record<
  SourceKind,
  { title: string; one: string; hint: string; placeholder: string; empty: string; add: string; paste: string }
> = {
  rss: {
    title: "RSS feeds",
    one: "RSS feed",
    hint: "Feed URLs starting with http:// or https://.",
    placeholder: "https://example.com/feed.xml",
    empty: "No feeds yet.",
    add: "Add feed",
    paste: "Paste feed URLs, one per line",
  },
  subreddits: {
    title: "Subreddits",
    one: "Subreddit",
    hint: 'Names without "r/", e.g. Anxiety.',
    placeholder: "Anxiety",
    empty: "No subreddits yet.",
    add: "Add subreddit",
    paste: "Paste subreddit names, one per line",
  },
  queries: {
    title: "Search queries",
    one: "Search query",
    hint: "Words the scout searches the web and news for.",
    placeholder: "burnout recovery tips",
    empty: "No search queries yet.",
    add: "Add query",
    paste: "Paste search queries, one per line",
  },
};

const isCadencePreset = (value: string): value is CadencePreset => CADENCE_PRESET_KEYS.some((key) => key === value);

// Stored schedule → form. No schedule row yet (brands seeded before 003): manual with empty lists;
// saving creates the row. An active custom cron (not a preset) starts on the daily preset so it stays on.
// The run hour starts on the stored (or pre-004 cron) hour, else DEFAULT_RUN_HOUR.
export const scheduleToFormValues = (schedule: BrandSchedule | null): ScheduleFormValues => {
  if (!schedule) {
    return {
      preset: "manual",
      sources: { rss: [], subreddits: [], queries: [] },
      runHour: DEFAULT_RUN_HOUR,
      timezone: DEFAULT_TIME_ZONE,
      dedupe: DEFAULT_DEDUPE_STRATEGY,
      preferBrowserZone: true,
    };
  }
  return {
    preset: schedule.preset ?? "daily_0700",
    sources: {
      rss: [...schedule.sources.rss],
      subreddits: [...schedule.sources.subreddits],
      queries: [...schedule.sources.queries],
    },
    runHour: schedule.runHour ?? DEFAULT_RUN_HOUR,
    timezone: schedule.timezone,
    dedupe: schedule.dedupe,
    preferBrowserZone: schedule.storedRunHour === null && !schedule.active,
  };
};

const strings = (formData: FormData, name: string): string[] =>
  formData.getAll(name).filter((value): value is string => typeof value === "string");

// A missing field reads as undefined (the schema default applies); a sent value is passed as is.
const optionalString = (formData: FormData, name: string): string | undefined => {
  const value = formData.get(name);
  return typeof value === "string" ? value : undefined;
};

// "" → null (no run time picked); "9" → 9; anything else is passed through so the schema reports it.
const readRunHour = (value: string | undefined): unknown => {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (trimmed === "") return null;
  return /^\d{1,2}$/.test(trimmed) ? Number(trimmed) : trimmed;
};

// Raw form data → schema input. Rows come in DOM order, so issue indexes match the rows on screen.
// An unknown preset is passed through as is so the shared schema reports it.
export const readScheduleFormData = (formData: FormData): unknown => {
  const preset = formData.get("preset");
  const presetValue = typeof preset === "string" ? preset : "";
  return {
    preset: presetValue,
    active: isCadencePreset(presetValue) && presetValue !== "manual",
    sources: { rss: strings(formData, "rss"), subreddits: strings(formData, "subreddits"), queries: strings(formData, "queries") },
    runHour: readRunHour(optionalString(formData, "runHour")),
    timezone: optionalString(formData, "timezone"),
    dedupe: optionalString(formData, "dedupe"),
  };
};

export const toScheduleFormInput = (values: ScheduleFormValues): ScheduleFormInput => ({
  preset: values.preset,
  active: values.preset !== "manual",
  sources: values.sources,
  runHour: values.runHour,
  timezone: values.timezone,
  dedupe: values.dedupe,
});

const emptyErrors = (): ScheduleErrors => ({ lists: {}, rows: { rss: {}, subreddits: {}, queries: {} } });

const isSourceKind = (value: string): value is SourceKind => SOURCE_KINDS.some((kind) => kind === value);

// First message per target; unknown paths are dropped (the form-level message still shows).
export const toScheduleErrors = (issues: readonly FieldIssue[]): ScheduleErrors => {
  const errors = emptyErrors();
  for (const issue of issues) {
    const [head, kind, index] = issue.path.split(".");
    if (head === "preset" || head === "active") {
      errors.preset ??= issue.message;
    } else if (head === "runHour" || head === "timezone" || head === "dedupe") {
      errors[head] ??= issue.message;
    } else if (head === "sources" && kind === undefined) {
      errors.sources ??= issue.message;
    } else if (head === "sources" && kind !== undefined && isSourceKind(kind)) {
      const row = index === undefined ? Number.NaN : Number(index);
      if (Number.isInteger(row)) errors.rows[kind][row] ??= issue.message;
      else errors.lists[kind] ??= issue.message;
    }
  }
  return errors;
};

export const hasScheduleErrors = (errors: ScheduleErrors): boolean =>
  errors.preset !== undefined ||
  errors.runHour !== undefined ||
  errors.timezone !== undefined ||
  errors.dedupe !== undefined ||
  errors.sources !== undefined ||
  Object.keys(errors.lists).length > 0 ||
  SOURCE_KINDS.some((kind) => Object.keys(errors.rows[kind]).length > 0);

export type PasteResult = {
  // The list after the paste: existing non-empty rows first, then the new lines.
  values: string[];
  added: number;
  duplicates: number;
  overflow: number;
};

// "Paste many": one source per line. Blank lines go, lines already in the list (case-insensitive)
// are skipped, and nothing goes past the per-list limit. Empty rows in the list are dropped.
export const mergePastedLines = (existing: readonly string[], text: string, max = SOURCES_PER_LIST_MAX): PasteResult => {
  const values = existing.filter((value) => value.trim() !== "");
  const seen = new Set(values.map((value) => value.trim().toLowerCase()));
  let added = 0;
  let duplicates = 0;
  let overflow = 0;
  for (const line of text.split(/\r?\n/)) {
    const value = line.trim();
    if (value === "") continue;
    const key = value.toLowerCase();
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    if (values.length >= max) {
      overflow += 1;
      continue;
    }
    seen.add(key);
    values.push(value);
    added += 1;
  }
  return { values, added, duplicates, overflow };
};

const NOUNS: Record<SourceKind, { one: string; many: string }> = {
  rss: { one: "RSS feed", many: "RSS feeds" },
  subreddits: { one: "subreddit", many: "subreddits" },
  queries: { one: "search query", many: "search queries" },
};

// Mid-sentence noun: "RSS feed", "subreddits", ...
export const sourceNoun = (kind: SourceKind, count: number): string => (count === 1 ? NOUNS[kind].one : NOUNS[kind].many);

// "Added 5 feeds. 2 were already in the list. 3 didn't fit: the limit is 20."
export const formatPasteResult = (result: PasteResult, kind: SourceKind): string => {
  const parts = [result.added === 0 ? "Nothing new to add." : `Added ${result.added} ${sourceNoun(kind, result.added)}.`];
  if (result.duplicates > 0) parts.push(`${result.duplicates} ${result.duplicates === 1 ? "was" : "were"} already in the list.`);
  if (result.overflow > 0) parts.push(`${result.overflow} didn't fit: the limit is ${SOURCES_PER_LIST_MAX}.`);
  return parts.join(" ");
};
