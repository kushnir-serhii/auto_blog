import { describe, expect, it } from "vitest";
import { brandHref, formatScheduleLine, formatSourceCount, languageCode, moduleLabel } from "@/features/brands/format";

describe("formatScheduleLine", () => {
  it("shows the preset and source count", () => {
    expect(formatScheduleLine({ preset: "daily_0700", cronPreset: "daily_0700", active: true, sourceCount: 8 })).toBe(
      "Daily 07:00 UTC · 8 sources",
    );
    expect(formatScheduleLine({ preset: "every_6h", cronPreset: "every_6h", active: true, sourceCount: 1 })).toBe(
      "Every 6 hours · 1 source",
    );
  });

  it("reads an inactive schedule as manual", () => {
    expect(formatScheduleLine({ preset: "manual", cronPreset: "daily_0700", active: false, sourceCount: 0 })).toBe(
      "Manual only · No sources",
    );
  });

  it("covers a non-preset cron and a missing schedule", () => {
    expect(formatScheduleLine({ preset: null, cronPreset: null, active: true, sourceCount: 3 })).toBe(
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
    expect(moduleLabel("blog_writer")).toBe("Blog");
    expect(brandHref("abc")).toBe("/brands/abc");
  });
});
