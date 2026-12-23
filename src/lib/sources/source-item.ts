import { z } from "zod";
import { SOURCE_KINDS } from "@/features/brands/schemas";

// One item read from a brand source (RSS / Atom feed, subreddit, Google News query). Every fetcher
// narrows its raw response into this shape; items that fail the schema are dropped.

export const SOURCE_ITEM_TITLE_MAX = 300;
export const SOURCE_ITEM_SUMMARY_MAX = 500;

export const sourceItemSchema = z.object({
  title: z.string().trim().min(1).max(SOURCE_ITEM_TITLE_MAX),
  url: z.url({ protocol: /^https?$/ }).max(2_000),
  // Plain text (HTML stripped, entities decoded), possibly empty.
  summary: z.string().max(SOURCE_ITEM_SUMMARY_MAX),
  publishedAt: z.date().nullable(),
  // Google News: the outlet split off the end of the title ("Headline - Publisher"); null elsewhere.
  publisher: z.string().max(200).nullable(),
  source: z.object({
    kind: z.enum(SOURCE_KINDS),
    // The brand source: feed URL, subreddit name or search query (same as `topics.sources[].ref`).
    ref: z.string().trim().min(1).max(2_000),
  }),
});

export type SourceItem = z.output<typeof sourceItemSchema>;
export type SourceRef = SourceItem["source"];
