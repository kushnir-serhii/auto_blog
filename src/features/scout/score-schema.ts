import { z } from "zod";

// Structured output of the Haiku scoring call (scout step 3). `sourceIndexes` point into the numbered
// item list of the prompt; indexes outside it are dropped by pickTopics, not treated as an error.

export const SCORED_TITLE_MAX = 120;
export const SCORED_ANGLE_MAX = 240;
export const SCORED_TOPICS_MAX = 8;
export const SCORED_SOURCES_MAX = 5;

export const scoredTopicSchema = z.object({
  title: z.string().trim().min(1).max(SCORED_TITLE_MAX),
  // One line the brand could write about.
  angle: z.string().trim().min(1).max(SCORED_ANGLE_MAX),
  // fit × freshness × usefulness.
  score: z.number().min(0).max(1),
  sourceIndexes: z.array(z.int().min(0)).min(1).max(SCORED_SOURCES_MAX),
});

export const scoutScoreSchema = z.object({
  topics: z.array(scoredTopicSchema).max(SCORED_TOPICS_MAX),
});

export type ScoredTopic = z.output<typeof scoredTopicSchema>;
export type ScoutScoreOutput = z.output<typeof scoutScoreSchema>;
