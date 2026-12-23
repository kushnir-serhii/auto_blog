import { describe, expect, it } from "vitest";
import { brandHref, formatScheduleLine, formatSourceCount, languageCode, moduleLabel } from "@/features/brands/format";
import type { ScheduleSummary } from "@/lib/db/brands";

const summary = (overrides: Partial<ScheduleSummary>): ScheduleSummary => ({
  preset: "daily_0700",
  cronPreset: "daily_0700",
  active: true,
  sourceCount: 8,
  runHour: 9,
  timezone: "Europe/Kyiv",
  dedupe: "voyage",
  ...overrides,
});

describe("formatScheduleLine", () => {
  it("shows the cadence, run time, zone and source count", () => {
    expect(formatScheduleLine(summary({}))).toBe("Daily 09:00 Europe/Kyiv · 8 sources");
    expect(formatScheduleLine(summary({ preset: "every_12h", cronPreset: "every_12h" }))).toBe(
      "Every 12 hours from 09:00 Europe/Kyiv · 8 sources",
    );
    expect(formatScheduleLine(summary({ preset: "every_6h", runHour: 0, timezone: "UTC", sourceCount: 1 }))).toBe(
      "Every 6 hours from 00:00 UTC · 1 source",
    );
  });

  it("reads a pre-004 row from its cron hour in UTC", () => {
    expect(formatScheduleLine(summary({ runHour: 7, timezone: "UTC" }))).toBe("Daily 07:00 UTC · 8 sources");
  });

  it("reads an inactive schedule as manual", () => {
    expect(formatScheduleLine(summary({ preset: "manual", active: false, sourceCount: 0 }))).toBe(
      "Manual only · No sources",
    );
  });

  it("covers a non-preset cron and a missing schedule", () => {
    expect(formatScheduleLine(summary({ preset: null, cronPreset: null, runHour: null, sourceCount: 3 }))).toBe(
      "Custom schedule · 3 sources",
    );
    expect(formatScheduleLine(null)).toBe("No schedule");
  });
});

describe("brand labels", () => {
  it("formats counts, codes, modules and links", () => {
    expect(formatSourceCount(0)).toBe("No sources");
    expect(formatSourceCount(20)).toBe("20 sources");
    expect(languageCode("uk")).toBe("UK");
    expect(moduleLabel("blog_writer")).toBe("Blog writer");
    expect(brandHref("abc")).toBe("/brands/abc");
  });
});
