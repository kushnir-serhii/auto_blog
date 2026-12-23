import { describe, expect, it } from "vitest";
import {
  BLOG_WRITER_DEFAULTS,
  blogWriterConfigSchema,
  readBlogWriterConfig,
  toStoredBlogWriterConfig,
} from "@/features/blog/config";
import { countWords, draftContentSchema, readDraftContent } from "@/features/blog/draft-schema";
import { DRAFT_MOVE_MESSAGES, draftMoveRefusal, isDraftEditable } from "@/features/blog/draft-status";
import {
  blogWriterToFormValues,
  readBlogWriterFormData,
  toBlogWriterFieldErrors,
} from "@/features/brands/blog-writer-form-state";

// Blog writer pure modules (007 slice 1): module config, draft content schema, owner status moves and
// the settings form state.

const content = {
  title: "Calm breathing at night",
  description: "A short guide to slow breathing before sleep.",
  slug: "calm-breathing-at-night",
  tags: ["sleep", "breathing"],
  faq: [{ question: "How long?", answer: "Five minutes is enough to start." }],
  quizCta: "sleep",
  body: "## Why it works\n\nSlow breathing.\n\n## How to start\n\nBreathe in for four.",
  intent: "explainer",
  wordCount: 1250,
};

const messagesOf = (result: ReturnType<typeof draftContentSchema.safeParse>) =>
  result.success ? [] : result.error.issues.map((issue) => [issue.path.join("."), issue.message]);

describe("blog writer config", () => {
  it("defaults to the Calmisu repo and author until saved", () => {
    expect(readBlogWriterConfig({})).toEqual({ config: BLOG_WRITER_DEFAULTS, saved: false });
    expect(readBlogWriterConfig(null)).toEqual({ config: BLOG_WRITER_DEFAULTS, saved: false });
    expect(BLOG_WRITER_DEFAULTS).toEqual({
      repo: "kushnir-serhii/calmisu_landing",
      branch: "main",
      contentDir: "src/content/blog",
      authorName: "Serhii K",
      authorBio: "Notes on anxiety, attention, and calm, practical tools.",
    });
  });

  it("reads a saved config as stored, with per-field fallbacks", () => {
    expect(readBlogWriterConfig({ repo: "me/site", branch: "", contentDir: "../x", authorName: 5, language: "uk" })).toEqual({
      saved: true,
      config: { repo: "me/site", branch: "main", contentDir: "src/content/blog", language: "uk" },
    });
  });

  it("validates and normalizes the form input", () => {
    expect(
      blogWriterConfigSchema.parse({ repo: " me/site ", branch: "release/v2", contentDir: "./posts/", authorName: " ", authorBio: "Bio" }),
    ).toEqual({ repo: "me/site", branch: "release/v2", contentDir: "posts", authorBio: "Bio" });

    const bad = blogWriterConfigSchema.safeParse({ repo: "https://github.com/me/site", branch: "a..b", contentDir: "/abs" });
    expect(bad.success ? [] : bad.error.issues.map((issue) => issue.path.join("."))).toEqual(["repo", "branch", "contentDir"]);
    for (const dir of ["src/../etc", "a//b", "a/./b", "src content"]) {
      expect(blogWriterConfigSchema.safeParse({ repo: "a/b", branch: "main", contentDir: dir }).success).toBe(false);
    }
    expect(blogWriterConfigSchema.safeParse({ repo: "a/b", branch: "main.lock", contentDir: "x" }).success).toBe(false);
  });

  it("stores only the fields that are set", () => {
    expect(toStoredBlogWriterConfig({ repo: "a/b", branch: "main", contentDir: "x" })).toEqual({
      repo: "a/b",
      branch: "main",
      contentDir: "x",
    });
  });
});

describe("draft content", () => {
  it("accepts a valid article and trims fields", () => {
    const parsed = draftContentSchema.parse({ ...content, title: "  Calm breathing at night  ", tags: [" sleep "] });
    expect(parsed).toMatchObject({ title: "Calm breathing at night", tags: ["sleep"], quizCta: "sleep" });
    expect(draftContentSchema.safeParse({ ...content, quizCta: undefined }).success).toBe(true);
  });

  it("enforces the calmisu_landing rules", () => {
    expect(messagesOf(draftContentSchema.safeParse({ ...content, description: "x".repeat(161) }))).toEqual([
      ["description", "Keep it to 160 characters or fewer."],
    ]);
    expect(messagesOf(draftContentSchema.safeParse({ ...content, slug: "calm--breathing" }))[0]?.[0]).toBe("slug");
    expect(messagesOf(draftContentSchema.safeParse({ ...content, slug: "a".repeat(81) }))[0]?.[0]).toBe("slug");
    expect(messagesOf(draftContentSchema.safeParse({ ...content, tags: [] }))).toEqual([["tags", "Add at least one tag."]]);
    expect(messagesOf(draftContentSchema.safeParse({ ...content, tags: ["a", "b", "c", "d", "e", "f"] }))).toEqual([
      ["tags", "Use at most 5 tags."],
    ]);
    const sixFaq = Array.from({ length: 6 }, () => content.faq[0]);
    expect(messagesOf(draftContentSchema.safeParse({ ...content, faq: sixFaq }))).toEqual([["faq", "Use at most 5 FAQ items."]]);
    expect(messagesOf(draftContentSchema.safeParse({ ...content, quizCta: "stress" }))).toEqual([
      ["quizCta", "Pick a quiz teaser from the list."],
    ]);
    expect(messagesOf(draftContentSchema.safeParse({ ...content, intent: "listicle" }))[0]?.[0]).toBe("intent");
  });

  it("refuses an H1 or an FAQ heading in the body", () => {
    expect(messagesOf(draftContentSchema.safeParse({ ...content, body: "# Title\n\nText" }))[0]?.[0]).toBe("body");
    expect(messagesOf(draftContentSchema.safeParse({ ...content, body: "Intro\n\n## FAQ\n\nQ?" }))).toEqual([
      ["body", 'Remove the "FAQ" heading from the body: questions go in the FAQ list.'],
    ]);
    expect(draftContentSchema.safeParse({ ...content, body: "## Frequently Asked Questions" }).success).toBe(false);
    // An H2 that merely starts with "FAQ"-like words, or a hashtag in text, is fine.
    expect(draftContentSchema.safeParse({ ...content, body: "## FAQs about breathing apps\n\nText #calm" }).success).toBe(true);
  });

  it("reads stored content leniently", () => {
    expect(readDraftContent({})).toEqual({
      title: "",
      description: "",
      slug: "",
      tags: [],
      faq: [],
      quizCta: null,
      body: "",
      intent: null,
      wordCount: null,
    });
    expect(readDraftContent("nope")).toMatchObject({ title: "", tags: [] });
    expect(
      readDraftContent({ ...content, tags: ["ok", 3, " "], faq: [{ question: "Q", answer: "A" }, { question: "Q" }], quizCta: "x", wordCount: -1 }),
    ).toMatchObject({ tags: ["ok"], faq: [{ question: "Q", answer: "A" }], quizCta: null, wordCount: null, intent: "explainer" });
  });

  it("counts words in Markdown", () => {
    expect(countWords("## Self-care at night\n\nTry [slow breathing](https://example.test) for **five** minutes.\n\n- one\n- two"))
      .toBe(11);
    expect(countWords("```\ncode block\n```\nДихайте повільно")).toBe(2);
  });
});

describe("owner draft moves", () => {
  it("allows only approve, unapprove and reject from the right status", () => {
    expect(draftMoveRefusal("pending_review", "approved")).toBeNull();
    expect(draftMoveRefusal("approved", "pending_review")).toBeNull();
    expect(draftMoveRefusal("pending_review", "rejected")).toBeNull();

    expect(draftMoveRefusal("generating", "approved")).toBe(DRAFT_MOVE_MESSAGES.approve);
    expect(draftMoveRefusal("published", "pending_review")).toBe(DRAFT_MOVE_MESSAGES.unapprove);
    expect(draftMoveRefusal("approved", "rejected")).toBe(DRAFT_MOVE_MESSAGES.reject);
    expect(draftMoveRefusal("failed", "rejected")).toBe(DRAFT_MOVE_MESSAGES.reject);
    expect(draftMoveRefusal("approved", "approved")).toBe(DRAFT_MOVE_MESSAGES.same);
  });

  it("edits only while pending_review", () => {
    expect(isDraftEditable("pending_review")).toBe(true);
    expect(isDraftEditable("approved")).toBe(false);
    expect(isDraftEditable("generating")).toBe(false);
  });
});

describe("blog writer settings form state", () => {
  it("reads form data, maps config to values and issues to fields", () => {
    const formData = new FormData();
    formData.set("repo", "a/b");
    formData.set("branch", "main");
    expect(readBlogWriterFormData(formData)).toEqual({ repo: "a/b", branch: "main", contentDir: "", authorName: "", authorBio: "" });
    expect(blogWriterToFormValues({ repo: "a/b", branch: "main", contentDir: "x" })).toEqual({
      repo: "a/b",
      branch: "main",
      contentDir: "x",
      authorName: "",
      authorBio: "",
    });
    expect(
      toBlogWriterFieldErrors([
        { path: "repo", message: "first" },
        { path: "repo", message: "second" },
        { path: "language", message: "not a form field" },
      ]),
    ).toEqual({ repo: "first" });
  });
});
