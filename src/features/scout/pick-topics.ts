import type { ScoutScoreOutput } from "@/features/scout/score-schema";
import type { TopicSource } from "@/lib/db/topics";
import { normalizeTitle } from "@/lib/sources/normalize";
import type { SourceItem } from "@/lib/sources/source-item";

// Pure picking steps of a scout run: which kept items go to the scorer, and which scored topics are
// saved. No DB, no LLM.

export const SCORING_ITEMS_MAX = 60;
export const TOPICS_PER_RUN_MAX = 5;
export const TOPIC_SCORE_MIN = 0.6;

export type PickedTopic = {
  title: string;
  angle: string;
  score: number;
  sources: TopicSource[];
};

// Newest first, undated last (stable: dedupe order breaks ties), at most `max`.
export const selectScoringItems = (items: readonly SourceItem[], max: number = SCORING_ITEMS_MAX): SourceItem[] =>
  [...items]
    .sort((a, b) => {
      if (a.publishedAt && b.publishedAt) return b.publishedAt.getTime() - a.publishedAt.getTime();
      if (a.publishedAt) return -1;
      if (b.publishedAt) return 1;
      return 0;
    })
    .slice(0, max);

export const toTopicSource = (item: SourceItem): TopicSource => ({
  title: item.title,
  url: item.url,
  kind: item.source.kind,
  ref: item.source.ref,
});

// Topics with score ≥ TOPIC_SCORE_MIN, best first, at most TOPICS_PER_RUN_MAX and never more than the
// items scored. Source indexes outside `items` are dropped (a topic left without sources is
// dropped); repeated indexes count once. A topic whose title matches a covered title or a better
// topic of this batch (normalized) is dropped.
export const pickTopics = (
  output: ScoutScoreOutput,
  items: readonly SourceItem[],
  coveredTitles: readonly string[],
): PickedTopic[] => {
  const seenTitles = new Set(coveredTitles.map(normalizeTitle).filter((title) => title !== ""));
  const limit = Math.min(TOPICS_PER_RUN_MAX, items.length);
  const ranked = output.topics
    .map((topic, order) => ({ topic, order }))
    .filter(({ topic }) => topic.score >= TOPIC_SCORE_MIN)
    .sort((a, b) => b.topic.score - a.topic.score || a.order - b.order);

  const picked: PickedTopic[] = [];
  for (const { topic } of ranked) {
    if (picked.length >= limit) break;
    const title = normalizeTitle(topic.title);
    if (title === "" || seenTitles.has(title)) continue;
    const indexes = [...new Set(topic.sourceIndexes)];
    const sources = indexes.flatMap((index) => {
      const item = items[index];
      return item ? [toTopicSource(item)] : [];
    });
    if (sources.length === 0) continue;
    seenTitles.add(title);
    picked.push({ title: topic.title, angle: topic.angle, score: topic.score, sources });
  }
  return picked;
};

// The text a topic is embedded by (stored in topic_embeddings).
export const topicEmbeddingText = (topic: { title: string; angle: string | null }): string =>
  topic.angle ? `${topic.title} — ${topic.angle}` : topic.title;
