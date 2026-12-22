import { describe, expect, it } from "vitest";
import {
  formatCoins,
  formatDateTime,
  formatJobKind,
  formatMonthDay,
  formatProvider,
  formatSearches,
  formatTokens,
  formatUsd,
  parsePageParam,
  totalPages,
  usagePageHref,
} from "@/features/usage/format";

describe("formatUsd", () => {
  it("keeps tiny provider costs visible", () => {
    expect(formatUsd(0.0012)).toBe("$0.0012");
    expect(formatUsd(0.00001)).toBe("$0.00001");
    expect(formatUsd(0.03125)).toBe("$0.03125");
  });

  it("shows two decimals for zero, round cents and whole dollars", () => {
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(0.1)).toBe("$0.10");
    expect(formatUsd(1.23456)).toBe("$1.23");
    expect(formatUsd(1234.5)).toBe("$1,234.50");
  });

  it("marks values below the stored precision", () => {
    expect(formatUsd(0.000001)).toBe("<$0.00001");
  });
});

describe("formatCoins", () => {
  it("pluralises and groups", () => {
    expect(formatCoins(0)).toBe("0 coins");
    expect(formatCoins(1)).toBe("1 coin");
    expect(formatCoins(-1)).toBe("-1 coin");
    expect(formatCoins(12_345)).toBe("12,345 coins");
  });
});

describe("token and search counts", () => {
  it("groups tokens and shows a dash when missing", () => {
    expect(formatTokens(1_234_567)).toBe("1,234,567");
    expect(formatTokens(0)).toBe("0");
    expect(formatTokens(undefined)).toBe("—");
  });

  it("pluralises searches", () => {
    expect(formatSearches(1)).toBe("1 search");
    expect(formatSearches(3)).toBe("3 searches");
  });
});

describe("dates (UTC)", () => {
  it("formats date-time and month start in UTC", () => {
    expect(formatDateTime("2026-12-22T23:59:00Z")).toBe("Dec 22, 23:59");
    expect(formatDateTime("2026-12-01T00:05:00+02:00")).toBe("Nov 30, 22:05");
    expect(formatMonthDay("2026-12-01T00:00:00.000Z")).toBe("Dec 1");
    expect(formatDateTime("not a date")).toBe("—");
  });
});

describe("labels", () => {
  it("names providers and job kinds", () => {
    expect(formatProvider("anthropic")).toBe("Anthropic");
    expect(formatProvider("other")).toBe("other");
    expect(formatJobKind("scout")).toBe("Scout");
    expect(formatJobKind(null)).toBe("—");
  });
});

describe("pagination", () => {
  it("parses ?page= safely", () => {
    expect(parsePageParam(undefined)).toBe(1);
    expect(parsePageParam("3")).toBe(3);
    expect(parsePageParam(["2", "5"])).toBe(2);
    expect(parsePageParam("0")).toBe(1);
    expect(parsePageParam("-2")).toBe(1);
    expect(parsePageParam("1.5")).toBe(1);
    expect(parsePageParam("abc")).toBe(1);
    expect(parsePageParam("99999999")).toBe(1);
  });

  it("counts pages and builds links", () => {
    expect(totalPages(0, 20)).toBe(1);
    expect(totalPages(20, 20)).toBe(1);
    expect(totalPages(21, 20)).toBe(2);
    expect(usagePageHref(1)).toBe("/usage");
    expect(usagePageHref(2)).toBe("/usage?page=2");
  });
});
