import type { SourceItem } from "@/lib/sources/source-item";

// What gets embedded for a source item: its title plus the start of its summary. The publisher is
// left out on purpose: it would pull different stories from one outlet closer together.
export const ITEM_SNIPPET_MAX = 200;

export const itemEmbeddingText = (item: Pick<SourceItem, "title" | "summary">): string => {
  const snippet = item.summary.trim().slice(0, ITEM_SNIPPET_MAX).trim();
  return snippet ? `${item.title.trim()}. ${snippet}` : item.title.trim();
};
