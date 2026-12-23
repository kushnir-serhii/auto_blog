import { describe, expect, it } from "vitest";
import {
  defaultSearchBrandId,
  focusCounter,
  focusLeftMessage,
  formatExactUtc,
  formatRelativeDate,
  formatScore,
  movedMessage,
  moreSourcesLabel,
  newTopicsHref,
  parseTopicsParams,
  sourceView,
  topicsHref,
  TRIAGE_ACTIONS,
  undoneMessage,
} from "@/features/topics/format";
import { applyTopicChange, neighborId } from "@/features/topics/inbox-state";
import { topicModuleActions } from "@/features/topics/module-actions";
import type { InboxTopic } from "@/lib/db/topics-inbox";

const BRAND = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const topic = (id: string, createdAt: string): InboxTopic => ({
  id,
  brandId: BRAND,
  brandName: "Calmisu",
  title: `Topic ${id}`,
  angle: null,
  score: 0.5,
  status: "new",
  sources: [],
  createdAt,
});

describe("parseTopicsParams", () => {
  it("defaults to New, all brands, page 1", () => {
    expect(parseTopicsParams({})).toEqual({ status: "new", brandId: null, page: 1 });
  });

  it("reads status, brand and page (first value of arrays)", () => {
    expect(parseTopicsParams({ status: ["saved", "skipped"], brand: ` ${BRAND} `, page: "3" })).toEqual({
      status: "saved",
      brandId: BRAND,
      page: 3,
    });
  });

  it("falls back on unknown or bad values", () => {
    expect(parseTopicsParams({ status: "used", brand: "", page: "0" })).toEqual({ status: "new", brandId: null, page: 1 });
    expect(parseTopicsParams({ status: "SAVED", page: "-2" }).status).toBe("new");
    expect(parseTopicsParams({ page: "2.5" }).page).toBe(1);
    expect(parseTopicsParams({ page: "99999999" }).page).toBe(1);
  });
});

describe("topicsHref", () => {
  it("leaves defaults out", () => {
    expect(topicsHref({})).toBe("/topics");
    expect(topicsHref({ status: "new", brandId: null, page: 1 })).toBe("/topics");
  });

  it("keeps status, brand and page in that order", () => {
    expect(topicsHref({ status: "skipped", brandId: BRAND, page: 2 })).toBe(`/topics?status=skipped&brand=${BRAND}&page=2`);
    expect(topicsHref({ brandId: BRAND })).toBe(`/topics?brand=${BRAND}`);
  });
});

describe("search panel", () => {
  it("defaults to the filtered brand, else the first one", () => {
    expect(defaultSearchBrandId(OTHER, [BRAND, OTHER])).toBe(OTHER);
    expect(defaultSearchBrandId(null, [BRAND, OTHER])).toBe(BRAND);
    expect(defaultSearchBrandId("unknown", [BRAND, OTHER])).toBe(BRAND);
    expect(defaultSearchBrandId(null, [])).toBeNull();
  });

  it("links to the new topics only when they aren't on screen", () => {
    const view = { status: "new" as const, brandId: null, page: 1 };
    expect(newTopicsHref(view, BRAND)).toBeNull();
    expect(newTopicsHref({ ...view, brandId: BRAND }, BRAND)).toBeNull();
    expect(newTopicsHref({ ...view, page: 2 }, BRAND)).toBe("/topics");
    expect(newTopicsHref({ ...view, status: "saved" }, BRAND)).toBe("/topics");
    expect(newTopicsHref({ ...view, status: "skipped", brandId: BRAND, page: 3 }, BRAND)).toBe(`/topics?brand=${BRAND}`);
    expect(newTopicsHref({ ...view, brandId: OTHER }, BRAND)).toBe(`/topics?brand=${BRAND}`);
  });

  it("counts the focus and speaks only near the limit", () => {
    expect(focusCounter(120, 300)).toBe("120 / 300");
    expect(focusLeftMessage(0, 300)).toBe("");
    expect(focusLeftMessage(249, 300)).toBe("");
    expect(focusLeftMessage(250, 300)).toBe("50 characters left.");
    expect(focusLeftMessage(299, 300)).toBe("1 character left.");
    expect(focusLeftMessage(300, 300)).toBe("Character limit reached.");
  });
});

describe("triage", () => {
  it("offers Save / Skip on New, Skip / Move to New on Saved, Restore on Skipped", () => {
    expect(TRIAGE_ACTIONS.new.map((action) => action.label)).toEqual(["Save", "Skip"]);
    expect(TRIAGE_ACTIONS.saved.map((action) => [action.label, action.to])).toEqual([
      ["Skip", "skipped"],
      ["Move to New", "new"],
    ]);
    expect(TRIAGE_ACTIONS.skipped).toEqual([{ to: "new", label: "Restore" }]);
  });

  it("announces each move and undo", () => {
    expect(movedMessage("new", "saved")).toBe("Saved.");
    expect(movedMessage("new", "skipped")).toBe("Skipped.");
    expect(movedMessage("saved", "new")).toBe("Moved to New.");
    expect(movedMessage("skipped", "new")).toBe("Restored to New.");
    expect(undoneMessage("saved")).toBe("Moved back to Saved.");
  });
});

describe("formatScore and dates", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");

  it("shows two decimals", () => {
    expect(formatScore(0.8234)).toBe("0.82");
    expect(formatScore(1)).toBe("1.00");
    expect(formatScore(0)).toBe("0.00");
  });

  it("formats relative dates", () => {
    expect(formatRelativeDate("2026-12-23T11:59:30Z", now)).toBe("just now");
    expect(formatRelativeDate("2026-12-23T11:55:00Z", now)).toBe("5 min ago");
    expect(formatRelativeDate("2026-12-23T09:00:00Z", now)).toBe("3 h ago");
    expect(formatRelativeDate("2026-12-22T08:00:00Z", now)).toBe("yesterday");
    expect(formatRelativeDate("2026-12-19T12:00:00Z", now)).toBe("4 days ago");
    expect(formatRelativeDate("2026-12-02T12:00:00Z", now)).toBe("Dec 2");
    expect(formatRelativeDate("2025-11-30T12:00:00Z", now)).toBe("Nov 30, 2025");
    // Clock skew: a date slightly in the future reads as now.
    expect(formatRelativeDate("2026-12-23T12:00:20Z", now)).toBe("just now");
    expect(formatRelativeDate("not a date", now)).toBe("—");
  });

  it("formats the exact UTC time", () => {
    expect(formatExactUtc("2026-12-22T14:05:00Z")).toBe("Dec 22, 2026, 14:05 UTC");
    expect(formatExactUtc("nope")).toBe("Unknown date");
  });
});

describe("sourceView", () => {
  it("uses the publisher from Google News titles", () => {
    expect(
      sourceView({ title: "Sleep and screens: what helps - BBC News", url: "https://news.google.com/rss/articles/x", kind: "queries", ref: "sleep" }),
    ).toEqual({ label: "BBC News", title: "Sleep and screens: what helps" });
    expect(sourceView({ title: "No publisher", url: "https://news.google.com/a", kind: "queries", ref: "q" })).toEqual({
      label: "Google News",
      title: "No publisher",
    });
  });

  it("names subreddits and strips www from hosts", () => {
    expect(sourceView({ title: "Help", url: "https://www.reddit.com/r/Anxiety/1", kind: "subreddits", ref: "Anxiety" }).label).toBe("r/Anxiety");
    expect(sourceView({ title: "Help", url: "https://www.reddit.com/r/x/1", kind: "subreddits", ref: "r/selfcare" }).label).toBe("r/selfcare");
    expect(sourceView({ title: "A - B", url: "https://www.psychologytoday.com/a", kind: "rss", ref: "feed" })).toEqual({
      label: "psychologytoday.com",
      title: "A - B",
    });
  });

  it("labels hidden sources", () => {
    expect(moreSourcesLabel(2)).toBe("+2 more");
  });
});

describe("applyTopicChange", () => {
  const a = topic("a", "2026-12-23T10:00:00Z");
  const b = topic("b", "2026-12-22T10:00:00Z");
  const c = topic("c", "2026-12-21T10:00:00Z");

  it("removes a topic", () => {
    expect(applyTopicChange([a, b, c], { type: "remove", id: "b" })).toEqual([a, c]);
    expect(applyTopicChange([a], { type: "remove", id: "x" })).toEqual([a]);
  });

  it("restores a topic in newest-first order without duplicates", () => {
    expect(applyTopicChange([a, c], { type: "restore", topic: b })).toEqual([a, b, c]);
    expect(applyTopicChange([a, b, c], { type: "restore", topic: b })).toEqual([a, b, c]);
    expect(applyTopicChange([], { type: "restore", topic: a })).toEqual([a]);
  });

  it("breaks created_at ties by id, descending", () => {
    const x = topic("x", "2026-12-23T10:00:00Z");
    expect(applyTopicChange([a], { type: "restore", topic: x }).map((item) => item.id)).toEqual(["x", "a"]);
  });
});

describe("neighborId", () => {
  const list = [topic("a", "2026-12-23T10:00:00Z"), topic("b", "2026-12-22T10:00:00Z")];

  it("picks the next card, else the previous one", () => {
    expect(neighborId(list, "a")).toBe("b");
    expect(neighborId(list, "b")).toBe("a");
    expect(neighborId([list[0]!], "a")).toBeNull();
    expect(neighborId(list, "x")).toBeNull();
  });
});

describe("topicModuleActions", () => {
  const modules = [
    { module: "blog_writer", enabled: true },
    { module: "ig_post", enabled: false },
    { module: "deep_research", enabled: true },
    { module: "image_gen", enabled: true },
  ] as const;

  it("offers Blog draft once the blog writer is built (007)", () => {
    expect(topicModuleActions(modules)).toEqual([{ module: "blog_writer", label: "Blog draft" }]);
    expect(topicModuleActions([{ module: "blog_writer", enabled: false }])).toEqual([]);
  });

  it("returns enabled and available modules only, in card order", () => {
    expect(topicModuleActions(modules, ["blog_writer", "ig_post", "deep_research", "image_gen"])).toEqual([
      { module: "deep_research", label: "Research" },
      { module: "blog_writer", label: "Blog draft" },
    ]);
    expect(topicModuleActions(modules, ["ig_post"])).toEqual([]);
    expect(topicModuleActions([], ["blog_writer"])).toEqual([]);
  });
});
