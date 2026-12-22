import { describe, expect, it } from "vitest";
import { checkModuleToggle, MODULE_NOT_AVAILABLE, toModuleToggleState } from "@/features/brands/module-toggle-state";
import { AVAILABLE_MODULES, isModuleAvailable, moduleDescription } from "@/features/brands/modules";
import {
  formatPasteResult,
  hasScheduleErrors,
  mergePastedLines,
  readScheduleFormData,
  scheduleToFormValues,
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
    });
    const parsed = scheduleFormSchema.safeParse(
      readScheduleFormData(
        formData([
          ["preset", "every_6h"],
          ["rss", "https://a.example/feed"],
          ["subreddits", "Anxiety"],
          ["queries", "calm tips"],
        ]),
      ),
    );
    expect(parsed.success && parsed.data).toEqual({
      preset: "every_6h",
      active: true,
      sources: { rss: ["https://a.example/feed"], subreddits: ["Anxiety"], queries: ["calm tips"] },
    });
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
    expect(scheduleToFormValues(null)).toEqual({ preset: "manual", sources: { rss: [], subreddits: [], queries: [] } });
    const sources = { rss: ["https://a.example/feed"], subreddits: [], queries: ["q"] };
    expect(
      scheduleToFormValues({ preset: null, cronPreset: null, active: true, sourceCount: 2, cron: "5 4 * * *", sources }),
    ).toEqual({ preset: "daily_0700", sources });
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
  it("has a description for every module and none available until 007", () => {
    for (const key of MODULE_KEYS) expect(moduleDescription(key).length).toBeGreaterThan(0);
    expect(AVAILABLE_MODULES).toEqual([]);
  });

  it("refuses modules that aren't built and lets available ones through", () => {
    expect(checkModuleToggle("blog_writer")).toEqual({ status: "error", message: MODULE_NOT_AVAILABLE });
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
