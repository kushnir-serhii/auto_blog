import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { toPlainText, truncate } from "@/lib/sources/plain-text";
import { SourceFetchError } from "@/lib/sources/source-fetch-error";
import { SOURCE_ITEM_SUMMARY_MAX, SOURCE_ITEM_TITLE_MAX, sourceItemSchema } from "@/lib/sources/source-item";
import type { SourceItem, SourceRef } from "@/lib/sources/source-item";

// RSS 2.0, RSS 1.0 (RDF) and Atom → SourceItem[]. The XML is parsed into `unknown` and narrowed with
// zod; items without a title or an http(s) link are dropped. No date filtering here (fetchAllSources).

export type ParseFeedOptions = {
  // Google News titles end with " - Publisher": split it off into `publisher`, leave summary empty
  // (its description only repeats the headline and the outlet).
  googleNews?: boolean;
};

const ARRAY_TAGS = new Set(["item", "entry", "link"]);

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  // `dc:date`, `content:encoded`, `atom:link` → `date`, `encoded`, `link`; `rdf:RDF` → `RDF`.
  removeNSPrefix: true,
  // Keep every value a string (no number coercion of titles like "2026").
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
  // CDATA is merged into the text node.
  cdataPropName: false,
  // XML entities are decoded by the parser; HTML entities inside the text by toPlainText.
  processEntities: true,
  htmlEntities: false,
  isArray: (tagName) => ARRAY_TAGS.has(tagName),
});

// A text node: plain string, or an element with attributes whose text sits in "#text".
const textNode = z
  .union([
    z.string(),
    z.number().transform(String),
    z.object({ "#text": z.union([z.string(), z.number().transform(String)]).optional() }).transform((node) => node["#text"] ?? ""),
  ])
  .optional()
  .catch(undefined);

const linkNode = z.union([
  z.string().transform((href) => ({ href, rel: undefined })),
  z
    .object({ "@_href": z.string().optional(), "@_rel": z.string().optional(), "#text": z.string().optional() })
    .transform((node) => ({ href: node["@_href"] ?? node["#text"], rel: node["@_rel"] })),
]);

const linksNode = z
  .array(z.unknown())
  .catch([])
  .transform((links) =>
    links.flatMap((link) => {
      const parsed = linkNode.safeParse(link);
      return parsed.success && parsed.data.href ? [{ href: parsed.data.href.trim(), rel: parsed.data.rel }] : [];
    }),
  );

const itemList = z.array(z.unknown()).catch([]);

const documentSchema = z.object({
  rss: z.object({ channel: z.object({ item: itemList.optional() }).catch({}) }).optional().catch(undefined),
  RDF: z.object({ item: itemList.optional() }).optional().catch(undefined),
  feed: z.object({ entry: itemList.optional() }).optional().catch(undefined),
});

const rssItemSchema = z.object({
  title: textNode,
  link: linksNode,
  guid: textNode,
  description: textNode,
  encoded: textNode,
  pubDate: textNode,
  date: textNode,
  source: textNode,
});

const atomEntrySchema = z.object({
  title: textNode,
  link: linksNode,
  id: textNode,
  summary: textNode,
  content: textNode,
  published: textNode,
  updated: textNode,
});

type Link = z.output<typeof linksNode>[number];

const isHttp = (value: string | undefined): value is string => value !== undefined && /^https?:\/\//i.test(value.trim());

const pickLink = (links: Link[], fallback?: string): string | undefined => {
  const alternate = links.find((link) => (link.rel === undefined || link.rel === "alternate") && isHttp(link.href));
  const any = links.find((link) => isHttp(link.href));
  const href = alternate?.href ?? any?.href;
  if (href) return href;
  return isHttp(fallback) ? fallback.trim() : undefined;
};

const parseDate = (...values: (string | undefined)[]): Date | null => {
  for (const value of values) {
    if (!value) continue;
    const date = new Date(value.trim());
    if (!Number.isNaN(date.getTime())) return date;
  }
  return null;
};

const splitPublisher = (title: string, source: string | undefined): { title: string; publisher: string | null } => {
  const publisher = source ? toPlainText(source, 200) : "";
  if (publisher && title.endsWith(` - ${publisher}`)) {
    return { title: title.slice(0, -(publisher.length + 3)).trim(), publisher };
  }
  const cut = title.lastIndexOf(" - ");
  if (cut > 0) return { title: title.slice(0, cut).trim(), publisher: publisher || title.slice(cut + 3).trim() };
  return { title, publisher: publisher || null };
};

type Draft = { title?: string; url?: string; summary?: string; publishedAt: Date | null; publisher: string | null };

const finish = (drafts: Draft[], source: SourceRef): SourceItem[] =>
  drafts.flatMap((draft) => {
    const parsed = sourceItemSchema.safeParse({
      title: draft.title ?? "",
      url: draft.url ?? "",
      summary: draft.summary ?? "",
      publishedAt: draft.publishedAt,
      publisher: draft.publisher,
      source,
    });
    return parsed.success ? [parsed.data] : [];
  });

const fromRssItem = (raw: unknown, options: ParseFeedOptions): Draft | null => {
  const parsed = rssItemSchema.safeParse(raw);
  if (!parsed.success) return null;
  const item = parsed.data;
  const plainTitle = toPlainText(item.title ?? "", SOURCE_ITEM_TITLE_MAX * 2);
  const { title, publisher } = options.googleNews
    ? splitPublisher(plainTitle, item.source)
    : { title: plainTitle, publisher: null };
  return {
    title: truncate(title, SOURCE_ITEM_TITLE_MAX),
    url: pickLink(item.link, item.guid),
    summary: options.googleNews ? "" : toPlainText(item.description || item.encoded || "", SOURCE_ITEM_SUMMARY_MAX),
    publishedAt: parseDate(item.pubDate, item.date),
    publisher,
  };
};

const fromAtomEntry = (raw: unknown): Draft | null => {
  const parsed = atomEntrySchema.safeParse(raw);
  if (!parsed.success) return null;
  const entry = parsed.data;
  return {
    title: toPlainText(entry.title ?? "", SOURCE_ITEM_TITLE_MAX),
    url: pickLink(entry.link, entry.id),
    summary: toPlainText(entry.summary || entry.content || "", SOURCE_ITEM_SUMMARY_MAX),
    publishedAt: parseDate(entry.published, entry.updated),
    publisher: null,
  };
};

const parseXml = (xml: string): unknown => {
  try {
    // `true` validates first, so broken XML throws instead of yielding a partial tree.
    const tree: unknown = parser.parse(xml, true);
    return tree;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new SourceFetchError("parse", `invalid XML: ${truncate(reason, 200)}`);
  }
};

export const parseFeed = (xml: string, source: SourceRef, options: ParseFeedOptions = {}): SourceItem[] => {
  const document = documentSchema.safeParse(parseXml(xml));
  if (!document.success) throw new SourceFetchError("parse", "not an RSS, Atom or RDF feed");
  const { rss, RDF, feed } = document.data;

  const isDraft = (draft: Draft | null): draft is Draft => draft !== null;
  if (rss) return finish((rss.channel.item ?? []).map((item) => fromRssItem(item, options)).filter(isDraft), source);
  if (RDF) return finish((RDF.item ?? []).map((item) => fromRssItem(item, options)).filter(isDraft), source);
  if (feed) return finish((feed.entry ?? []).map(fromAtomEntry).filter(isDraft), source);
  throw new SourceFetchError("parse", "not an RSS, Atom or RDF feed");
};
