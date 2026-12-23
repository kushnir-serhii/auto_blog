import { fetchText } from "@/lib/sources/fetch-text";
import type { FetchTextOptions } from "@/lib/sources/fetch-text";
import { parseRedditListing } from "@/lib/sources/parse-reddit-listing";
import { SourceFetchError } from "@/lib/sources/source-fetch-error";
import type { SourceItem } from "@/lib/sources/source-item";

export const subredditUrl = (name: string): string =>
  `https://www.reddit.com/r/${encodeURIComponent(name)}/top.json?t=day&limit=10&raw_json=1`;

// Top posts of the day of a subreddit (`sources.subreddits[]`) through the public JSON listing.
// Reddit often blocks cloud IPs (403 / 429): that is reported as an `http` failure for this source.
export const fetchSubreddit = async (name: string, options: FetchTextOptions = {}): Promise<SourceItem[]> => {
  const body = await fetchText(subredditUrl(name), "application/json", options);
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    throw new SourceFetchError("parse", "invalid JSON");
  }
  return parseRedditListing(json, { kind: "subreddits", ref: name });
};
