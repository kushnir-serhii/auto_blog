import { describe, expect, it } from "vitest";
import { BLOG_MESSAGES } from "@/features/blog/blog-draft-state";
import {
  draftHref,
  draftReadyMessage,
  initialBlogView,
  isBlogBusy,
  pollToBlogView,
  startToBlogView,
  TOPIC_BLOG_MESSAGES,
} from "@/features/blog/topic-blog-state";
import { isTimedNotice } from "@/features/topics/inbox-state";

// Blog draft on a topic card (007 slice 3): card states from server data, the start action and polling.

const DRAFT = "33333333-3333-4333-8333-333333333333";
const JOB = "44444444-4444-4444-8444-444444444444";

describe("topic blog view", () => {
  it("starts from the topic's live draft", () => {
    expect(initialBlogView(null)).toEqual({ status: "idle" });
    expect(initialBlogView({ draftId: DRAFT, status: "generating" })).toEqual({ status: "writing", draftId: DRAFT });
    expect(initialBlogView({ draftId: DRAFT, status: "pending_review" })).toEqual({ status: "live", draftId: DRAFT, message: null });
    expect(initialBlogView({ draftId: DRAFT, status: "approved" })).toMatchObject({ status: "live" });
  });

  it("maps every start / regenerate answer", () => {
    expect(startToBlogView({ status: "started", draftId: DRAFT, jobId: JOB })).toEqual({ status: "writing", draftId: DRAFT });
    expect(startToBlogView({ status: "finished", draftId: DRAFT, jobId: JOB })).toEqual({ status: "ready", draftId: DRAFT });
    expect(startToBlogView({ status: "failed", draftId: DRAFT, jobId: JOB, message: BLOG_MESSAGES.timeout })).toEqual({
      status: "failed",
      draftId: DRAFT,
      message: BLOG_MESSAGES.timeout,
    });
    expect(startToBlogView({ status: "regenerate_failed", draftId: DRAFT, jobId: JOB, message: "Timed out." })).toEqual({
      status: "failed",
      draftId: DRAFT,
      message: "Regenerate failed: Timed out. Your previous draft is unchanged.",
    });
    expect(startToBlogView({ status: "live_draft", draftId: DRAFT, message: BLOG_MESSAGES.liveDraft })).toEqual({
      status: "live",
      draftId: DRAFT,
      message: BLOG_MESSAGES.liveDraft,
    });
    expect(startToBlogView({ status: "live_draft", draftId: null, message: BLOG_MESSAGES.liveDraft })).toMatchObject({
      draftId: null,
    });
    expect(startToBlogView({ status: "error", message: BLOG_MESSAGES.moduleOff })).toEqual({
      status: "error",
      draftId: null,
      message: BLOG_MESSAGES.moduleOff,
    });
  });

  it("keeps polling while generating and stops on any other status", () => {
    const poll = (draftStatus: Parameters<typeof pollToBlogView>[0]) => pollToBlogView(draftStatus, DRAFT);
    expect(poll({ status: "ok", draftStatus: "generating", jobId: JOB, error: null })).toBeNull();
    expect(poll({ status: "ok", draftStatus: "pending_review", jobId: JOB, error: null })).toEqual({ status: "ready", draftId: DRAFT });
    expect(poll({ status: "ok", draftStatus: "failed", jobId: JOB, error: "Writer timed out." })).toEqual({
      status: "failed",
      draftId: DRAFT,
      message: "Writer timed out.",
    });
    expect(poll({ status: "ok", draftStatus: "failed", jobId: JOB, error: null })).toMatchObject({ message: BLOG_MESSAGES.failed });
    expect(poll({ status: "ok", draftStatus: "rejected", jobId: JOB, error: null })).toEqual({
      status: "error",
      draftId: null,
      message: TOPIC_BLOG_MESSAGES.rejected,
    });
    // A failed check keeps the draft id, so Retry checks again instead of starting a second draft.
    expect(poll({ status: "error", message: TOPIC_BLOG_MESSAGES.checkFailed })).toEqual({
      status: "error",
      draftId: DRAFT,
      message: TOPIC_BLOG_MESSAGES.checkFailed,
    });
  });

  it("is busy only while writing; links and notice copy", () => {
    expect(isBlogBusy({ status: "writing", draftId: null })).toBe(true);
    expect(isBlogBusy({ status: "failed", draftId: DRAFT, message: "x" })).toBe(false);
    expect(draftHref(DRAFT)).toBe(`/drafts/${DRAFT}`);
    expect(draftReadyMessage("Calm breathing")).toBe("Draft ready for “Calm breathing”.");
  });

  it("keeps the Draft ready notice until dismissed", () => {
    expect(isTimedNotice({ kind: "draft", id: 1, message: "Draft ready.", href: draftHref(DRAFT) })).toBe(false);
    expect(isTimedNotice({ kind: "error", id: 2, message: "No." })).toBe(false);
    expect(isTimedNotice({ kind: "done", id: 3, message: "Moved back." })).toBe(true);
  });
});
