import blogArticle from "./blog-article.json";
import ping from "./ping.json";
import scoutScore from "./scout-score.json";

// Static registry so bundlers (Next, Trigger.dev) see every fixture; no dynamic fs reads.
// Add a JSON file next to this one and register it here.
export const LLM_FIXTURES = {
  ping,
  // Topic Scout scoring (004): generic topics over item indexes 0–5, four of them score ≥ 0.6.
  "scout-score": scoutScore,
  // Blog writer (007): one explainer article; `{{topicTitle}}`, `{{topicAngle}}`, `{{sourceTitle}}` and
  // `{{sourceUrl}}` are filled from the topic (fixtureVars), the slug is derived from the title.
  "blog-article": blogArticle,
} as const satisfies Record<string, unknown>;

export type LlmFixture = keyof typeof LLM_FIXTURES;
