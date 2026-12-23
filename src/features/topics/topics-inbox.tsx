"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import type { ReactNode } from "react";
import { draftHref, draftReadyMessage } from "@/features/blog/topic-blog-state";
import type { TopicLiveDraftView } from "@/features/blog/topic-blog-state";
import { setTopicStatusAction } from "@/features/topics/actions";
import type { TopicStatusActionState } from "@/features/topics/actions";
import { movedMessage, undoneMessage } from "@/features/topics/format";
import type { TopicTab } from "@/features/topics/format";
import { applyTopicChange, isTimedNotice, neighborId, topicCardId, UNDO_WINDOW_MS } from "@/features/topics/inbox-state";
import type { InboxNotice, InboxNoticeDraft } from "@/features/topics/inbox-state";
import type { TopicModuleAction } from "@/features/topics/module-actions";
import { TopicCard } from "@/features/topics/topic-card";
import { TopicsNotice } from "@/features/topics/topics-notice";
import type { InboxTopic } from "@/lib/db/topics-inbox";

type TopicsInboxProps = {
  tab: TopicTab;
  // One page from the server; refreshed after every change (revalidatePath).
  topics: InboxTopic[];
  now: number;
  // By brand id; empty arrays until a module is built.
  moduleActions: Record<string, readonly TopicModuleAction[]>;
  // Live blog drafts by topic id (topics without one are absent).
  liveDrafts: Record<string, TopicLiveDraftView>;
  // Shown when the tab has no topics (also after the last one leaves).
  empty: ReactNode;
  pagination: ReactNode;
};

const NO_ACTIONS: readonly TopicModuleAction[] = [];
const FAILED = "Couldn't change the topic. Check the connection and try again.";

const callAction = async (topicId: string, status: TopicTab): Promise<TopicStatusActionState> => {
  try {
    return await setTopicStatusAction(topicId, status);
  } catch {
    return { status: "error", message: FAILED };
  }
};

// The topic list with Save / Skip / Undo. A moved topic leaves the tab at once (useOptimistic); when
// the action fails the transition ends without a server change, so the topic comes back by itself.
export const TopicsInbox = ({ tab, topics, now, moduleActions, liveDrafts, empty, pagination }: TopicsInboxProps) => {
  const [visible, applyChange] = useOptimistic(topics, applyTopicChange);
  const [notice, setNotice] = useState<InboxNotice | null>(null);
  const [paused, setPaused] = useState(false);
  const [, startTransition] = useTransition();
  const regionRef = useRef<HTMLElement>(null);
  const nextId = useRef(0);

  // The id re-keys the box, so a repeat result ("Saved." twice) is announced again.
  const show = (draft: InboxNoticeDraft) => {
    nextId.current += 1;
    setPaused(false);
    setNotice({ ...draft, id: nextId.current });
  };

  // Results clear after a few seconds (paused while hovered or focused); errors and "Draft ready"
  // stay until dismissed.
  useEffect(() => {
    if (!notice || !isTimedNotice(notice) || paused) return;
    const timer = setTimeout(() => setNotice(null), UNDO_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [notice, paused]);

  // Keep keyboard focus in the list: the next card, else the previous one, else the list itself.
  const focusNeighbor = (topic: InboxTopic) => {
    const target = neighborId(visible, topic.id);
    const element = target ? document.getElementById(topicCardId(target)) : regionRef.current;
    element?.focus();
  };

  // The draft's topic is `used` now and leaves the list on refresh; the link stays in the notice.
  // Focus moves only if it was on that card (a Trigger.dev run can end while the owner is elsewhere).
  const draftReady = (topic: InboxTopic, draftId: string) => {
    const card = document.getElementById(topicCardId(topic.id));
    if (card && document.activeElement && card.contains(document.activeElement)) focusNeighbor(topic);
    show({ kind: "draft", message: draftReadyMessage(topic.title), href: draftHref(draftId) });
  };

  const move = (topic: InboxTopic, to: TopicTab) => {
    focusNeighbor(topic);

    startTransition(async () => {
      applyChange({ type: "remove", id: topic.id });
      const result = await callAction(topic.id, to);
      if (result.status === "ok") show({ kind: "moved", topic, from: tab, to, message: movedMessage(tab, to) });
      else show({ kind: "error", message: result.message });
    });
  };

  const undo = () => {
    if (notice?.kind !== "moved") return;
    const { topic, from } = notice;
    setNotice(null);
    setPaused(false);
    startTransition(async () => {
      applyChange({ type: "restore", topic });
      const result = await callAction(topic.id, from);
      if (result.status === "ok") show({ kind: "done", message: undoneMessage(from) });
      else show({ kind: "error", message: result.message });
    });
  };

  return (
    <section ref={regionRef} tabIndex={-1} aria-label="Topics" className="flex flex-col gap-4 outline-none">
      {visible.length === 0 ? (
        empty
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((topic) => (
            <TopicCard
              key={topic.id}
              topic={topic}
              tab={tab}
              now={now}
              moduleActions={moduleActions[topic.brandId] ?? NO_ACTIONS}
              liveDraft={liveDrafts[topic.id] ?? null}
              onMove={(to) => move(topic, to)}
              onDraftReady={(draftId) => draftReady(topic, draftId)}
            />
          ))}
        </ul>
      )}
      {pagination}
      <TopicsNotice notice={notice} onUndo={undo} onDismiss={() => setNotice(null)} onPause={setPaused} />
    </section>
  );
};
