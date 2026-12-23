import { normalizeTitle, normalizeUrl } from "@/lib/sources/normalize";
import type { SourceItem } from "@/lib/sources/source-item";

// The `basic` duplicate check (and step 1 of the embedding strategies): drops an item whose
// normalized link is among the recent topics' source links or earlier in the batch, or whose
// normalized title equals a recent topic's title or an earlier item's. Pure; first occurrence wins.

export type RecentTopicKeys = { title: string; sourceUrls: readonly string[] };
export type BasicDropReason = "url" | "title";

export type BasicDedupeResult = {
  kept: SourceItem[];
  dropped: { item: SourceItem; reason: BasicDropReason }[];
};

export const basicDedupe = (items: readonly SourceItem[], recent: readonly RecentTopicKeys[]): BasicDedupeResult => {
  const urls = new Set(recent.flatMap((topic) => topic.sourceUrls.map(normalizeUrl)));
  const titles = new Set(recent.map((topic) => normalizeTitle(topic.title)).filter((title) => title !== ""));
  const kept: SourceItem[] = [];
  const dropped: BasicDedupeResult["dropped"] = [];

  for (const item of items) {
    const url = normalizeUrl(item.url);
    const title = normalizeTitle(item.title);
    if (urls.has(url)) {
      dropped.push({ item, reason: "url" });
      continue;
    }
    if (title !== "" && titles.has(title)) {
      dropped.push({ item, reason: "title" });
      continue;
    }
    urls.add(url);
    if (title !== "") titles.add(title);
    kept.push(item);
  }
  return { kept, dropped };
};
