import type { BrandLanguage } from "@/features/brands/schemas";
import { fetchText } from "@/lib/sources/fetch-text";
import type { FetchTextOptions } from "@/lib/sources/fetch-text";
import { parseFeed } from "@/lib/sources/parse-feed";
import type { SourceItem } from "@/lib/sources/source-item";

const REGION: Readonly<Record<BrandLanguage, { gl: string; ceid: string }>> = {
  en: { gl: "US", ceid: "US:en" },
  uk: { gl: "UA", ceid: "UA:uk" },
};

export const googleNewsUrl = (query: string, language: BrandLanguage): string => {
  const region = REGION[language];
  return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${language}&gl=${region.gl}&ceid=${region.ceid}`;
};

// A brand search query (`sources.queries[]`) through Google News RSS (free, no key).
export const fetchGoogleNews = async (
  query: string,
  language: BrandLanguage,
  options: FetchTextOptions = {},
): Promise<SourceItem[]> => {
  const xml = await fetchText(googleNewsUrl(query, language), "application/rss+xml, application/xml;q=0.9", options);
  return parseFeed(xml, { kind: "queries", ref: query }, { googleNews: true });
};
