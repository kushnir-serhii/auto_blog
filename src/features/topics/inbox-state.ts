import type { TopicTab } from "@/features/topics/format";
import type { InboxTopic } from "@/lib/db/topics-inbox";

// Client state of the Topics list (006). Pure: no server-only imports.

// Optimistic changes on top of the server list: a moved topic leaves the tab, an undone one comes back.
export type TopicChange = { type: "remove"; id: string } | { type: "restore"; topic: InboxTopic };

// Newest first (created_at, then id), like listInboxTopics.
const newestFirst = (a: InboxTopic, b: InboxTopic): number => {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? 1 : -1;
};

export const applyTopicChange = (topics: readonly InboxTopic[], change: TopicChange): InboxTopic[] => {
  switch (change.type) {
    case "remove":
      return topics.filter((topic) => topic.id !== change.id);
    case "restore":
      return [...topics.filter((topic) => topic.id !== change.topic.id), change.topic].sort(newestFirst);
    default: {
      const unreachable: never = change;
      return unreachable;
    }
  }
};

// The result line under the list. `moved` offers Undo for a few seconds; `draft` links the new blog
// draft (its topic leaves the list) and stays until dismissed or replaced, like errors.
export type InboxNotice =
  | { kind: "moved"; id: number; topic: InboxTopic; from: TopicTab; to: TopicTab; message: string }
  | { kind: "done"; id: number; message: string }
  | { kind: "draft"; id: number; message: string; href: string }
  | { kind: "error"; id: number; message: string };

// A notice before it gets its id (Omit over each member of the union).
export type InboxNoticeDraft = InboxNotice extends infer Notice
  ? Notice extends InboxNotice
    ? Omit<Notice, "id">
    : never
  : never;

export const UNDO_WINDOW_MS = 8_000;

// Notices that clear by themselves after UNDO_WINDOW_MS.
export const isTimedNotice = (notice: InboxNotice): boolean => notice.kind === "moved" || notice.kind === "done";

// The card to focus after one leaves: the next one, else the previous, else none.
export const neighborId = (topics: readonly InboxTopic[], id: string): string | null => {
  const index = topics.findIndex((topic) => topic.id === id);
  if (index === -1) return null;
  return topics[index + 1]?.id ?? topics[index - 1]?.id ?? null;
};

export const topicCardId = (topicId: string): string => `topic-${topicId}`;
