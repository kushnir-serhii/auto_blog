import { describe, expect, it } from "vitest";
import { checkModuleToggle, MODULE_NOT_AVAILABLE, toModuleToggleState } from "@/features/brands/module-toggle-state";
import { AVAILABLE_MODULES, isModuleAvailable, moduleDescription } from "@/features/brands/modules";
import {
  RUN_HOUR_OPTIONS,
  TIME_ZONE_CHOICES,
  cadenceHint,
  formatPasteResult,
  hasScheduleErrors,
  mergePastedLines,
  readScheduleFormData,
  runHourHint,
  scheduleToFormValues,
  timeZoneOptions,
  toListedTimeZone,
  toScheduleErrors,
} from "@/features/brands/schedule-form-state";
import { MODULE_KEYS } from "@/lib/db/owner";
import { scheduleFormSchema, toFieldIssues } from "@/features/brands/schemas";

const formData = (entries: Array<[string, string]>): FormData => {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
};

describe("schedule form state", () => {
  it("derives active from the cadence: manual is off, a running preset is on", () => {
    expect(readScheduleFormData(formData([["preset", "manual"]]))).toEqual({
      preset: "manual",
      active: false,
      sources: { rss: [], subreddits: [], queries: [] },
      runHour: undefined,
      timezone: undefined,
      dedupe: undefined,
    });
    const parsed = scheduleFormSchema.safeParse(
      readScheduleFormData(
        formData([
          ["preset", "every_6h"],
          ["rss", "https://a.example/feed"],
          ["subreddits", "Anxiety"],
          ["queries", "calm tips"],
          ["runHour", "9"],
          ["timezone", "Europe/Kyiv"],
          ["dedupe", "supabase_gte"],
        ]),
      ),
    );
    expect(parsed.success && parsed.data).toEqual({
      preset: "every_6h",
      active: true,
      sources: { rss: ["https://a.example/feed"], subreddits: ["Anxiety"], queries: ["calm tips"] },
      runHour: 9,
      timezone: "Europe/Kyiv",
      dedupe: "supabase_gte",
    });
  });

  it("reads the run time, zone and duplicate check and maps their errors", () => {
    const read = readScheduleFormData(
      formData([
        ["preset", "daily_0700"],
        ["queries", "calm"],
        ["runHour", "noon"],
        ["timezone", "Mars/Base"],
        ["dedupe", "magic"],
      ]),
    );
    expect(read).toMatchObject({ runHour: "noon", timezone: "Mars/Base", dedupe: "magic" });
    const parsed = scheduleFormSchema.safeParse(read);
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const errors = toScheduleErrors(toFieldIssues(parsed.error));
    expect(errors).toMatchObject({
      runHour: "Pick a run time.",
      timezone: "Pick a time zone from the list.",
      dedupe: "Pick a duplicate check from the list.",
    });
    expect(hasScheduleErrors(errors)).toBe(true);

    // A blank run time on a running cadence is required; on manual it's fine.
    const blank = scheduleFormSchema.safeParse(
      readScheduleFormData(formData([["preset", "every_12h"], ["queries", "calm"], ["runHour", ""], ["timezone", "UTC"]])),
    );
    expect(blank.success ? null : toScheduleErrors(toFieldIssues(blank.error)).runHour).toBe("Pick a run time.");
    expect(
      scheduleFormSchema.safeParse(readScheduleFormData(formData([["preset", "manual"], ["runHour", ""], ["timezone", "UTC"]])))
        .success,
    ).toBe(true);
  });

  it("builds the hints and the time-zone list", () => {
    expect(cadenceHint("every_12h", 9, "Europe/Kyiv")).toBe("Runs at 09:00 and 21:00, Europe/Kyiv.");
    expect(cadenceHint("daily_0700", 7, "UTC")).toBe("Runs at 07:00, UTC.");
    expect(cadenceHint("manual", 7, "UTC")).toMatch(/schedule is off/);
    expect(runHourHint("every_6h")).toMatch(/first run of the day/i);
    expect(RUN_HOUR_OPTIONS).toHaveLength(24);
    expect(RUN_HOUR_OPTIONS[23]).toEqual({ value: 23, label: "23:00" });
    expect(timeZoneOptions([null, "UTC", "Asia/Tokyo", "Asia/Tokyo", "America/Argentina/Buenos_Aires"])).toEqual([
      ...TIME_ZONE_CHOICES,
      "Asia/Tokyo",
      "America/Argentina/Buenos_Aires",
    ]);
    expect(toListedTimeZone("Europe/Kiev")).toBe("Europe/Kyiv");
    expect(toListedTimeZone("Etc/UTC")).toBe("UTC");
    expect(toListedTimeZone("Asia/Tokyo")).toBe("Asia/Tokyo");
    expect(toListedTimeZone("Mars/Base")).toBe("Mars/Base");
  });

  it("maps issue paths to the cadence, the whole schedule, a list and a row", () => {
    const parsed = scheduleFormSchema.safeParse(
      readScheduleFormData(
        formData([
          ["preset", "daily_0700"],
          ["rss", "https://ok.example/feed"],
          ["rss", "https://ok.example/other"],
          ["rss", "not a url"],
          ["subreddits", "r/Anxiety"],
        ]),
      ),
    );
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const errors = toScheduleErrors(toFieldIssues(parsed.error));
    expect(errors.rows.rss).toEqual({ 2: "\"not a url\" isn't a valid http(s) URL." });
    expect(errors.rows.subreddits[0]).toMatch(/without "r\/"/);
    expect(hasScheduleErrors(errors)).toBe(true);

    const other = toScheduleErrors([
      { path: "preset", message: "Pick" },
      { path: "sources", message: "Add one" },
      { path: "sources.queries", message: "Too many" },
      { path: "unknown", message: "Dropped" },
    ]);
    expect(other).toEqual({
      preset: "Pick",
      sources: "Add one",
      lists: { queries: "Too many" },
      rows: { rss: {}, subreddits: {}, queries: {} },
    });
    expect(hasScheduleErrors(toScheduleErrors([]))).toBe(false);
  });

  it("an active schedule with no sources fails on the whole-schedule path", () => {
    const parsed = scheduleFormSchema.safeParse(readScheduleFormData(formData([["preset", "every_12h"]])));
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(toScheduleErrors(toFieldIssues(parsed.error)).sources).toMatch(/at least one/);
  });

  it("starts brands without a schedule on manual with empty lists, custom crons on daily", () => {
    expect(scheduleToFormValues(null)).toEqual({
      preset: "manual",
      sources: { rss: [], subreddits: [], queries: [] },
      runHour: 7,
      timezone: "UTC",
      dedupe: "voyage",
      preferBrowserZone: true,
    });
    const sources = { rss: ["https://a.example/feed"], subreddits: [], queries: ["q"] };
    const base = { cronPreset: null, sourceCount: 2, timezone: "UTC", dedupe: "voyage", sources } as const;
    expect(
      scheduleToFormValues({ ...base, preset: null, active: true, cron: "5 4 * * *", runHour: null, storedRunHour: null }),
    ).toEqual({ preset: "daily_0700", sources, runHour: 7, timezone: "UTC", dedupe: "voyage", preferBrowserZone: false });
  });

  it("keeps pre-004 running rows on their cron hour in UTC; never-saved inactive rows follow the browser", () => {
    const sources = { rss: [], subreddits: [], queries: ["q"] };
    const old = { cronPreset: "every_12h", sourceCount: 1, timezone: "UTC", dedupe: "basic", sources } as const;
    expect(
      scheduleToFormValues({ ...old, preset: "every_12h", active: true, cron: "0 */12 * * *", runHour: 0, storedRunHour: null }),
    ).toMatchObject({ preset: "every_12h", runHour: 0, timezone: "UTC", dedupe: "basic", preferBrowserZone: false });
    expect(
      scheduleToFormValues({ ...old, preset: "manual", active: false, cron: "0 7 * * *", runHour: 7, storedRunHour: null }),
    ).toMatchObject({ preset: "manual", runHour: 7, preferBrowserZone: true });
    expect(
      scheduleToFormValues({ ...old, preset: "manual", active: false, cron: "0 7 * * *", runHour: 9, storedRunHour: 9 }),
    ).toMatchObject({ runHour: 9, preferBrowserZone: false });
  });

  it("pastes one source per line: skips blanks and duplicates, stops at the limit", () => {
    const result = mergePastedLines(["Anxiety", ""], "  calm \n\nanxiety\nCalm\nsleep\nfocus", 4);
    expect(result).toEqual({ values: ["Anxiety", "calm", "sleep", "focus"], added: 3, duplicates: 2, overflow: 0 });
    const full = mergePastedLines(["a", "b"], "c\r\nd\ne", 3);
    expect(full).toEqual({ values: ["a", "b", "c"], added: 1, duplicates: 0, overflow: 2 });
    expect(formatPasteResult(full, "rss")).toBe("Added 1 RSS feed. 2 didn't fit: the limit is 20.");
    expect(formatPasteResult(result, "subreddits")).toBe("Added 3 subreddits. 2 were already in the list.");
    expect(formatPasteResult(mergePastedLines(["a"], "A"), "queries")).toBe(
      "Nothing new to add. 1 was already in the list.",
    );
  });
});

describe("module toggles", () => {
  it("has a description for every module and only the blog writer available (007)", () => {
    for (const key of MODULE_KEYS) expect(moduleDescription(key).length).toBeGreaterThan(0);
    expect(AVAILABLE_MODULES).toEqual(["blog_writer"]);
  });

  it("refuses modules that aren't built and lets available ones through", () => {
    expect(checkModuleToggle("blog_writer")).toBeNull();
    expect(checkModuleToggle("ig_post")).toEqual({ status: "error", message: MODULE_NOT_AVAILABLE });
    expect(checkModuleToggle("blog_writer", [])).toEqual({ status: "error", message: MODULE_NOT_AVAILABLE });
    expect(isModuleAvailable("blog_writer", ["blog_writer"])).toBe(true);
    expect(checkModuleToggle("blog_writer", ["blog_writer"])).toBeNull();
  });

  it("maps data results to switch states", () => {
    expect(toModuleToggleState({ status: "ok", module: { module: "blog_writer", enabled: true } })).toEqual({
      status: "saved",
      enabled: true,
    });
    expect(toModuleToggleState({ status: "not_found" }).status).toBe("error");
    expect(toModuleToggleState({ status: "not_configured" }).status).toBe("error");
    expect(toModuleToggleState({ status: "error", message: "Nope" })).toEqual({ status: "error", message: "Nope" });
  });
});
