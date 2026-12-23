import { z } from "zod";
import { toPlainText, truncate } from "@/lib/sources/plain-text";
import { SourceFetchError } from "@/lib/sources/source-fetch-error";
import { SOURCE_ITEM_SUMMARY_MAX, SOURCE_ITEM_TITLE_MAX, sourceItemSchema } from "@/lib/sources/source-item";
import type { SourceItem, SourceRef } from "@/lib/sources/source-item";

// Reddit listing JSON (`/r/<name>/top.json?raw_json=1`) → SourceItem[]. Skips stickied and over_18
// posts. The item URL is the post's permalink on reddit.com; a link post's external URL goes into
// the summary when it has no self text.

const REDDIT_ORIGIN = "https://www.reddit.com";

const listingSchema = z.object({
  data: z.object({ children: z.array(z.unknown()) }),
});

const postSchema = z.object({
  data: z.object({
    title: z.string(),
    permalink: z.string().startsWith("/"),
    selftext: z.string().optional().catch(undefined),
    url: z.string().optional().catch(undefined),
    created_utc: z.number().optional().catch(undefined),
    stickied: z.boolean().optional().catch(undefined),
    over_18: z.boolean().optional().catch(undefined),
    is_self: z.boolean().optional().catch(undefined),
  }),
});

const externalUrl = (url: string | undefined): string | null => {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return host === "redd.it" || host.endsWith(".redd.it") || host === "reddit.com" || host.endsWith(".reddit.com") ? null : url;
  } catch {
    return null;
  }
};

export const parseRedditListing = (json: unknown, source: SourceRef): SourceItem[] => {
  const listing = listingSchema.safeParse(json);
  if (!listing.success) throw new SourceFetchError("parse", "not a Reddit listing");

  return listing.data.data.children.flatMap((child) => {
    const post = postSchema.safeParse(child);
    if (!post.success) return [];
    const data = post.data.data;
    if (data.stickied === true || data.over_18 === true) return [];

    const selftext = toPlainText(data.selftext ?? "", SOURCE_ITEM_SUMMARY_MAX);
    const link = externalUrl(data.url);
    const summary = selftext || (link ? truncate(`Link: ${link}`, SOURCE_ITEM_SUMMARY_MAX) : "");
    const item = sourceItemSchema.safeParse({
      title: toPlainText(data.title, SOURCE_ITEM_TITLE_MAX),
      url: `${REDDIT_ORIGIN}${data.permalink}`,
      summary,
      publishedAt: data.created_utc === undefined ? null : new Date(data.created_utc * 1000),
      publisher: null,
      source,
    });
    return item.success ? [item.data] : [];
  });
};
