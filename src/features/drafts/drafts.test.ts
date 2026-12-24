import { describe, expect, it } from "vitest";
import { draftContentSchema, readDraftContent } from "@/features/blog/draft-schema";
import {
  canAddFaq,
  splitTags,
  toDraftContentInput,
  toDraftFieldErrors,
  toDraftFormValues,
} from "@/features/drafts/draft-form-state";
import type { DraftFormValues } from "@/features/drafts/draft-form-state";
import { DRAFT_PAGE_MESSAGES, pollOutcome, regenerateOutcome } from "@/features/drafts/draft-workspace-state";
import {
  coinsEstimateLabel,
  DRAFT_TAB_STATUSES,
  DRAFT_TABS,
  draftsHref,
  formatWordCount,
  parseDraftsParams,
  quizCtaLabel,
  tabCount,
  tabOfStatus,
} from "@/features/drafts/format";
import { DRAFT_STATUSES } from "@/features/blog/draft-status";

const BRAND = "6f1c2c7e-1b7a-4a39-9d43-0a8d1c3e5f10";
const DRAFT = "0b6f1d5e-3f1c-4b2a-8e7d-2c9a4f6b8d01";

const values = (overrides: Partial<DraftFormValues> = {}): DraftFormValues => ({
  title: "Calm breathing at night",
  description: "A short guide to slower breathing before sleep.",
  slug: "calm-breathing-at-night",
  tags: "sleep, breathing ,  , anxiety",
  quizCta: "sleep",
  faq: [{ question: "How long?", answer: "About five minutes." }],
  body: "## Why it helps\n\nSlow breathing [calms](https://example.org) the body.",
  ...overrides,
});

describe("drafts queue URL state", () => {
  it("parses tab, brand and page with safe defaults", () => {
    expect(parseDraftsParams({})).toEqual({ tab: "review", brandId: null, page: 1 });
    expect(parseDraftsParams({ tab: "approved", brand: BRAND, page: "3" })).toEqual({ tab: "approved", brandId: BRAND, page: 3 });
    expect(parseDraftsParams({ tab: "nope", brand: " ", page: "-2" })).toEqual({ tab: "review", brandId: null, page: 1 });
    expect(parseDraftsParams({ tab: ["published", "rejected"], page: "1e3" })).toEqual({ tab: "published", brandId: null, page: 1 });
  });

  it("builds one URL per view, defaults left out", () => {
    expect(draftsHref({})).toBe("/drafts");
    expect(draftsHref({ tab: "review", page: 1 })).toBe("/drafts");
    expect(draftsHref({ tab: "rejected", brandId: BRAND, page: 2 })).toBe(`/drafts?tab=rejected&brand=${BRAND}&page=2`);
  });

  it("puts every status in exactly one tab, generating and failed under To review", () => {
    for (const status of DRAFT_STATUSES) {
      const tabs = DRAFT_TABS.filter((tab) => DRAFT_TAB_STATUSES[tab].includes(status));
      expect(tabs).toEqual([tabOfStatus(status)]);
    }
    expect(tabOfStatus("generating")).toBe("review");
    expect(tabOfStatus("failed")).toBe("review");
  });

  it("counts a tab across its statuses", () => {
    const counts = { generating: 1, pending_review: 3, failed: 2, approved: 4, published: 0, rejected: 5 };
    expect(tabCount("review", counts)).toBe(6);
    expect(tabCount("approved", counts)).toBe(4);
    expect(tabCount("published", counts)).toBe(0);
  });

  it("formats word counts, coins and quiz labels", () => {
    expect(formatWordCount(1342)).toBe("1,342 words");
    expect(formatWordCount(1)).toBe("1 word");
    expect(formatWordCount(null)).toBeNull();
    expect(coinsEstimateLabel(20)).toBe("Uses about 20 coins");
    expect(quizCtaLabel(null)).toBe("None");
    expect(quizCtaLabel("racingThoughts")).toBe("Racing thoughts quiz");
  });
});

describe("draft edit form", () => {
  it("round-trips stored content to form values", () => {
    const stored = readDraftContent({
      title: "T",
      description: "D",
      slug: "t",
      tags: ["a", "b"],
      faq: [{ question: "Q", answer: "A" }],
      body: "Body",
      intent: "guide",
      wordCount: 1,
    });
    expect(toDraftFormValues(stored)).toEqual({
      title: "T",
      description: "D",
      slug: "t",
      tags: "a, b",
      quizCta: "",
      faq: [{ question: "Q", answer: "A" }],
      body: "Body",
    });
  });

  it("builds schema-valid content: tags split, intent kept, word count from the body", () => {
    const content = toDraftContentInput(values(), "guide");
    const parsed = draftContentSchema.safeParse(content);
    expect(parsed.success).toBe(true);
    expect(content).toMatchObject({ tags: ["sleep", "breathing", "anxiety"], intent: "guide", quizCta: "sleep", wordCount: 8 });
  });

  it("drops the quiz teaser for None and defaults a missing intent", () => {
    const content = toDraftContentInput(values({ quizCta: "" }), null);
    expect(content).not.toHaveProperty("quizCta");
    expect(content.intent).toBe("explainer");
  });

  it("lets the schema refuse bad input with field errors", () => {
    const content = toDraftContentInput(
      values({ slug: "Not A Slug", tags: "", quizCta: "bogus", body: "# Title\n\nText", faq: [{ question: "", answer: "x" }] }),
      "explainer",
    );
    const parsed = draftContentSchema.safeParse(content);
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const errors = toDraftFieldErrors(
      parsed.error.issues.map((issue) => ({ path: issue.path.map(String).join("."), message: issue.message })),
    );
    expect(Object.keys(errors).sort()).toEqual(["body", "faq.0.question", "quizCta", "slug", "tags"]);
  });

  it("maps nested issue paths to one key per field", () => {
    expect(
      toDraftFieldErrors([
        { path: "tags.2", message: "Keep it short." },
        { path: "tags", message: "second" },
        { path: "faq", message: "Use at most 5 FAQ items." },
        { path: "faq.1.answer", message: "Enter an answer." },
      ]),
    ).toEqual({ tags: "Keep it short.", faq: "Use at most 5 FAQ items.", "faq.1.answer": "Enter an answer." });
  });

  it("splits comma tags and caps the FAQ list at five", () => {
    expect(splitTags(" a,,b , c ")).toEqual(["a", "b", "c"]);
    const item = { question: "q", answer: "a" };
    expect(canAddFaq(Array.from({ length: 4 }, () => item))).toBe(true);
    expect(canAddFaq(Array.from({ length: 5 }, () => item))).toBe(false);
  });
});

describe("draft page writing state", () => {
  it("polls a queued regenerate and announces an inline one", () => {
    expect(regenerateOutcome({ status: "started", draftId: DRAFT, jobId: DRAFT })).toEqual({ type: "poll", draftId: DRAFT });
    expect(regenerateOutcome({ status: "finished", draftId: DRAFT, jobId: DRAFT })).toEqual({
      type: "notice",
      notice: { kind: "ok", message: DRAFT_PAGE_MESSAGES.newVersion },
    });
    // Failures show in the page's state panel after revalidation.
    expect(regenerateOutcome({ status: "failed", draftId: DRAFT, jobId: DRAFT, message: "x" })).toEqual({ type: "none" });
    expect(regenerateOutcome({ status: "regenerate_failed", draftId: DRAFT, jobId: DRAFT, message: "x" })).toEqual({ type: "none" });
    expect(regenerateOutcome({ status: "error", message: "Turn on Blog writer for this brand first." })).toEqual({
      type: "notice",
      notice: { kind: "error", message: "Turn on Blog writer for this brand first." },
    });
  });

  it("keeps polling while generating and stops on any other status", () => {
    expect(pollOutcome({ status: "ok", draftStatus: "generating", jobId: null, error: null })).toBeNull();
    expect(pollOutcome({ status: "ok", draftStatus: "pending_review", jobId: null, error: null })).toEqual({
      notice: { kind: "ok", message: DRAFT_PAGE_MESSAGES.newVersion },
    });
    expect(pollOutcome({ status: "ok", draftStatus: "pending_review", jobId: null, error: "boom" })).toEqual({ notice: null });
    expect(pollOutcome({ status: "ok", draftStatus: "failed", jobId: null, error: "boom" })).toEqual({ notice: null });
    expect(pollOutcome({ status: "error", message: "" })).toEqual({
      notice: { kind: "error", message: DRAFT_PAGE_MESSAGES.checkFailed },
    });
  });
});
