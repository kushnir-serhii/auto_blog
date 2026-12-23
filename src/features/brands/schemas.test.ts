import { describe, expect, it } from "vitest";
import {
  brandFormSchema,
  CADENCE_PRESET_KEYS,
  countSources,
  cronToPreset,
  MANUAL_PLACEHOLDER_CRON,
  presetToCron,
  readStoredSources,
  scheduleFormSchema,
  scheduleFormToRow,
  scheduleToPreset,
  SOURCES_PER_LIST_MAX,
  sourcesSchema,
  toFieldIssues,
} from "@/features/brands/schemas";
import type { FieldIssue } from "@/features/brands/schemas";

const issuesOf = (result: { success: true } | { success: false; error: Parameters<typeof toFieldIssues>[0] }): FieldIssue[] =>
  result.success ? [] : toFieldIssues(result.error);

const validBrand = { name: "Calmisu", nichePrompt: "Wellness ideas", voicePrompt: "Warm", languages: ["en"] };

describe("brandFormSchema", () => {
  it("trims values, dedupes languages and turns a blank voice prompt into null", () => {
    const parsed = brandFormSchema.parse({
      name: "  Calmisu  ",
      nichePrompt: " niche ",
      voicePrompt: "   ",
      languages: ["uk", "en", "uk"],
    });
    expect(parsed).toEqual({ name: "Calmisu", nichePrompt: "niche", voicePrompt: null, languages: ["en", "uk"] });
    expect(brandFormSchema.parse({ ...validBrand, voicePrompt: undefined }).voicePrompt).toBeNull();
  });

  it("rejects a blank or over-long name and a missing niche prompt with readable messages", () => {
    expect(issuesOf(brandFormSchema.safeParse({ ...validBrand, name: "   " }))).toEqual([
      { path: "name", message: "Enter a brand name." },
    ]);
    expect(issuesOf(brandFormSchema.safeParse({ ...validBrand, name: "x".repeat(81) }))).toEqual([
      { path: "name", message: "Keep the name to 80 characters or fewer." },
    ]);
    expect(issuesOf(brandFormSchema.safeParse({ ...validBrand, nichePrompt: "" }))).toEqual([
      { path: "nichePrompt", message: "Describe the niche the scout should look for." },
    ]);
  });

  it("needs at least one known language", () => {
    expect(issuesOf(brandFormSchema.safeParse({ ...validBrand, languages: [] }))).toEqual([
      { path: "languages", message: "Pick at least one language." },
    ]);
    expect(issuesOf(brandFormSchema.safeParse({ ...validBrand, languages: ["en", "de"] }))).toEqual([
      { path: "languages", message: "Pick English and / or Ukrainian." },
    ]);
  });
});

describe("sourcesSchema", () => {
  it("accepts valid lists, trims items and fills missing lists", () => {
    const parsed = sourcesSchema.parse({ rss: [" https://example.com/feed.xml "], subreddits: ["Anxiety", "self_care"] });
    expect(parsed).toEqual({ rss: ["https://example.com/feed.xml"], subreddits: ["Anxiety", "self_care"], queries: [] });
    expect(countSources(parsed)).toBe(3);
  });

  it("rejects an invalid or non-http URL and points at the row", () => {
    expect(issuesOf(sourcesSchema.safeParse({ rss: ["https://ok.example/feed", "not a url", "ftp://example.com/feed"] }))).toEqual([
      { path: "rss.1", message: '"not a url" isn\'t a valid http(s) URL.' },
      { path: "rss.2", message: '"ftp://example.com/feed" isn\'t a valid http(s) URL.' },
    ]);
  });

  it("rejects an r/ prefix and invalid subreddit names", () => {
    expect(issuesOf(sourcesSchema.safeParse({ subreddits: ["r/Anxiety", "/r/selfcare", "bad name!"] }))).toEqual([
      { path: "subreddits.0", message: 'Write the subreddit name without "r/" (e.g. "Anxiety").' },
      { path: "subreddits.1", message: 'Write the subreddit name without "r/" (e.g. "selfcare").' },
      { path: "subreddits.2", message: '"bad name!" isn\'t a subreddit name: use 2–21 letters, digits or underscores.' },
    ]);
  });

  it("rejects blank rows and duplicates", () => {
    expect(issuesOf(sourcesSchema.safeParse({ queries: ["calm breathing", "  "] }))).toEqual([
      { path: "queries.1", message: "Remove the empty query row or fill it in." },
    ]);
    expect(issuesOf(sourcesSchema.safeParse({ subreddits: ["Anxiety", "anxiety"] }))).toEqual([
      { path: "subreddits.1", message: "This subreddit is already in the list." },
    ]);
    expect(issuesOf(sourcesSchema.safeParse({ rss: ["https://Example.com/feed", "https://example.com/feed"] }))).toEqual([
      { path: "rss.1", message: "This feed is already in the list." },
    ]);
  });

  it("rejects over-long lists and items", () => {
    const tooMany = Array.from({ length: SOURCES_PER_LIST_MAX + 1 }, (_, index) => `query ${index}`);
    expect(issuesOf(sourcesSchema.safeParse({ queries: tooMany }))).toEqual([
      { path: "queries", message: "Use at most 20 search queries." },
    ]);
    const feeds = Array.from({ length: SOURCES_PER_LIST_MAX + 1 }, (_, index) => `https://example.com/${index}`);
    expect(issuesOf(sourcesSchema.safeParse({ rss: feeds }))).toEqual([{ path: "rss", message: "Use at most 20 RSS feeds." }]);
    expect(issuesOf(sourcesSchema.safeParse({ queries: ["q".repeat(201)] }))).toEqual([
      { path: "queries.0", message: "Search queries can be at most 200 characters." },
    ]);
  });
});

describe("readStoredSources", () => {
  it("keeps string items and tolerates malformed rows", () => {
    expect(readStoredSources({ rss: ["https://a.example", 3], queries: "nope" })).toEqual({
      rss: ["https://a.example"],
      subreddits: [],
      queries: [],
    });
    expect(readStoredSources(null)).toEqual({ rss: [], subreddits: [], queries: [] });
  });
});

describe("cadence presets", () => {
  it("maps presets to cron and back", () => {
    expect(presetToCron("daily_0700")).toBe("0 7 * * *");
    expect(presetToCron("every_12h")).toBe("0 */12 * * *");
    expect(presetToCron("every_6h")).toBe("0 */6 * * *");
    expect(presetToCron("manual")).toBe(MANUAL_PLACEHOLDER_CRON);
    for (const preset of CADENCE_PRESET_KEYS) {
      if (preset !== "manual") expect(cronToPreset(presetToCron(preset))).toBe(preset);
    }
  });

  it("returns null for an unknown cron and ignores extra spaces", () => {
    expect(cronToPreset("*/5 * * * *")).toBeNull();
    expect(cronToPreset("0 9,10 * * *")).toBeNull();
    expect(cronToPreset(" 0  */6 * * * ")).toBe("every_6h");
  });

  it("reads generated crons back as their preset", () => {
    expect(cronToPreset("0 9 * * *")).toBe("daily_0700");
    expect(cronToPreset("0 9,21 * * *")).toBe("every_12h");
    expect(cronToPreset("0 3,9,15,21 * * *")).toBe("every_6h");
    expect(scheduleToPreset({ cron: "0 9,21 * * *", active: true })).toBe("every_12h");
  });

  it("derives the preset of a stored schedule from cron and active", () => {
    expect(scheduleToPreset({ cron: "0 */6 * * *", active: true })).toBe("every_6h");
    expect(scheduleToPreset({ cron: "0 */6 * * *", active: false })).toBe("manual");
    expect(scheduleToPreset({ cron: "*/5 * * * *", active: true })).toBeNull();
  });
});

describe("scheduleFormSchema", () => {
  it("rejects an active schedule without sources", () => {
    expect(issuesOf(scheduleFormSchema.safeParse({ preset: "daily_0700", active: true, sources: {}, runHour: 7 }))).toEqual([
      { path: "sources", message: "Add at least one RSS feed, subreddit or search query to turn the schedule on." },
    ]);
  });

  it("rejects an active manual schedule", () => {
    expect(
      issuesOf(scheduleFormSchema.safeParse({ preset: "manual", active: true, sources: { queries: ["calm"] } })),
    ).toEqual([{ path: "preset", message: "Pick a cadence to turn the schedule on, or switch it off for manual runs." }]);
  });

  it("rejects an unknown preset", () => {
    expect(issuesOf(scheduleFormSchema.safeParse({ preset: "hourly", active: false, sources: {} }))).toEqual([
      { path: "preset", message: "Pick how often the scout runs." },
    ]);
  });

  it("allows an inactive schedule without sources and maps the form to columns", () => {
    const manual = scheduleFormSchema.parse({ preset: "manual", active: false, sources: {}, runHour: 9, timezone: "Europe/Kyiv" });
    expect(scheduleFormToRow(manual)).toEqual({
      cron: MANUAL_PLACEHOLDER_CRON,
      active: false,
      sources: { rss: [], subreddits: [], queries: [] },
      run_hour: 9,
      timezone: "Europe/Kyiv",
      dedupe: "voyage",
    });
    const running = scheduleFormSchema.parse({
      preset: "every_12h",
      active: true,
      sources: { queries: ["calm"] },
      runHour: 9,
      timezone: " Europe/Kyiv ",
      dedupe: "basic",
    });
    expect(scheduleFormToRow(running)).toEqual({
      cron: "0 9,21 * * *",
      active: true,
      sources: { rss: [], subreddits: [], queries: ["calm"] },
      run_hour: 9,
      timezone: "Europe/Kyiv",
      dedupe: "basic",
    });
    const sixHours = scheduleFormSchema.parse({ preset: "every_6h", active: true, sources: { queries: ["calm"] }, runHour: 23 });
    expect(scheduleFormToRow(sixHours)).toMatchObject({ cron: "0 5,11,17,23 * * *", run_hour: 23, timezone: "UTC" });
  });

  it("checks the run hour, time zone and duplicate check", () => {
    const base = { preset: "daily_0700", active: true, sources: { queries: ["calm"] } } as const;
    expect(issuesOf(scheduleFormSchema.safeParse({ ...base }))).toEqual([{ path: "runHour", message: "Pick a run time." }]);
    for (const runHour of [-1, 24, 7.5]) {
      expect(issuesOf(scheduleFormSchema.safeParse({ ...base, runHour }))).toEqual([
        { path: "runHour", message: "Pick a run time." },
      ]);
    }
    expect(scheduleFormSchema.safeParse({ ...base, runHour: 0 }).success).toBe(true);
    expect(scheduleFormSchema.safeParse({ ...base, runHour: 23 }).success).toBe(true);
    expect(issuesOf(scheduleFormSchema.safeParse({ ...base, runHour: 9, timezone: "Mars/Base" }))).toEqual([
      { path: "timezone", message: "Pick a time zone from the list." },
    ]);
    expect(issuesOf(scheduleFormSchema.safeParse({ ...base, runHour: 9, timezone: "" }))).toEqual([
      { path: "timezone", message: "Pick a time zone from the list." },
    ]);
    expect(issuesOf(scheduleFormSchema.safeParse({ ...base, runHour: 9, dedupe: "magic" }))).toEqual([
      { path: "dedupe", message: "Pick a duplicate check from the list." },
    ]);
    // Manual: no run hour needed.
    expect(scheduleFormSchema.safeParse({ preset: "manual", active: false, sources: {} }).success).toBe(true);
  });
});
