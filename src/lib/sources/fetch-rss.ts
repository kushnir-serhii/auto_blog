import { fetchText } from "@/lib/sources/fetch-text";
import type { FetchTextOptions } from "@/lib/sources/fetch-text";
import { parseFeed } from "@/lib/sources/parse-feed";
import type { SourceItem } from "@/lib/sources/source-item";

const FEED_ACCEPT = "application/rss+xml, application/atom+xml, application/rdf+xml, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5";

export const isGoogleNewsUrl = (url: string): boolean => {
  try {
    return new URL(url).hostname.toLowerCase() === "news.google.com";
  } catch {
    return false;
  }
};

// One RSS / Atom / RDF feed of a brand (`sources.rss[]`). A Google News RSS URL pasted as a feed
// gets the same title cleanup as a search query.
export const fetchRss = async (url: string, options: FetchTextOptions = {}): Promise<SourceItem[]> => {
  const xml = await fetchText(url, FEED_ACCEPT, options);
  return parseFeed(xml, { kind: "rss", ref: url }, { googleNews: isGoogleNewsUrl(url) });
};
