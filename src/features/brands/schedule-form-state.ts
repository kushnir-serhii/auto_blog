import { CADENCE_PRESET_KEYS, SOURCE_KINDS, SOURCES_PER_LIST_MAX } from "@/features/brands/schemas";
import type { CadencePreset, FieldIssue, ScheduleFormInput, SourceKind } from "@/features/brands/schemas";
import type { BrandSchedule } from "@/lib/db/brands";

// State shared by the schedule form (client) and saveScheduleAction. Pure: no server-only imports.
// The cadence is the only on / off control: "manual" saves active = false, any running preset saves
// active = true. So the form never sends a contradictory pair.

export type ScheduleFormValues = {
  preset: CadencePreset;
  sources: Record<SourceKind, string[]>;
};

export type ScheduleErrors = {
  // Cadence (paths "preset" and "active").
  preset?: string;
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

export const CADENCE_OPTIONS: ReadonlyArray<{ preset: CadencePreset; label: string; hint: string }> = [
  { preset: "manual", label: "Manual only (off)", hint: "The schedule is off. The scout runs only when you start it." },
  { preset: "daily_0700", label: "Daily at 07:00 UTC", hint: "On: the scout runs every day at 07:00 UTC." },
  { preset: "every_12h", label: "Every 12 hours (UTC)", hint: "On: the scout runs at 00:00 and 12:00 UTC." },
  {
    preset: "every_6h",
    label: "Every 6 hours (UTC)",
    hint: "On: the scout runs at 00:00, 06:00, 12:00 and 18:00 UTC.",
  },
];

export const cadenceHint = (preset: CadencePreset): string =>
  CADENCE_OPTIONS.find((option) => option.preset === preset)?.hint ?? "";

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
export const scheduleToFormValues = (schedule: BrandSchedule | null): ScheduleFormValues => {
  if (!schedule) return { preset: "manual", sources: { rss: [], subreddits: [], queries: [] } };
  const preset = schedule.preset ?? "daily_0700";
  return {
    preset,
    sources: {
      rss: [...schedule.sources.rss],
      subreddits: [...schedule.sources.subreddits],
      queries: [...schedule.sources.queries],
    },
  };
};

const strings = (formData: FormData, name: string): string[] =>
  formData.getAll(name).filter((value): value is string => typeof value === "string");

// Raw form data → schema input. Rows come in DOM order, so issue indexes match the rows on screen.
// An unknown preset is passed through as is so the shared schema reports it.
export const readScheduleFormData = (formData: FormData): unknown => {
  const preset = formData.get("preset");
  const presetValue = typeof preset === "string" ? preset : "";
  return {
    preset: presetValue,
    active: isCadencePreset(presetValue) && presetValue !== "manual",
    sources: { rss: strings(formData, "rss"), subreddits: strings(formData, "subreddits"), queries: strings(formData, "queries") },
  };
};

export const toScheduleFormInput = (values: ScheduleFormValues): ScheduleFormInput => ({
  preset: values.preset,
  active: values.preset !== "manual",
  sources: values.sources,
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
