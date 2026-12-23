import type { FetchLike } from "@/lib/sources/fetch-text";
import { DEVTO_WEBDEV_FEED, FREELANCE_BUSINESS_FEED, NEXTJS_FEED } from "@/lib/sources/fixtures/dev-feeds";
import type { FixtureFeed, FixtureNews, FixtureSubreddit } from "@/lib/sources/fixtures/fixture-types";
import {
  NEWS_AI_TOOLS,
  NEWS_ANXIETY_COPING,
  NEWS_FREELANCE_TIPS,
  NEWS_SELF_CARE,
  NEWS_STRESS_RESEARCH,
  NEWS_UK_FREELANCE,
  NEWS_UK_WELLNESS,
} from "@/lib/sources/fixtures/google-news";
import { renderFeed, renderGoogleNews, renderRedditListing } from "@/lib/sources/fixtures/render";
import {
  SUBREDDIT_ANXIETY,
  SUBREDDIT_FREELANCE,
  SUBREDDIT_MINDFULNESS,
  SUBREDDIT_NEXTJS,
  SUBREDDIT_SELFCARE,
  SUBREDDIT_WEBDEV,
} from "@/lib/sources/fixtures/subreddits";
import { CALM_LIVING_FEED, GREATER_GOOD_FEED, PSYCHOLOGY_FEED } from "@/lib/sources/fixtures/wellness-feeds";

// Fixture mode of the source fetchers: a `fetch` stand-in that answers every source URL from the
// static registry below (no fs, no network). The seed brands' sources (src/lib/db/owner.ts) map to
// matching fixtures; any other source picks one from its kind's pool by a hash of its ref, so a
// brand with several feeds still gets distinct, deterministic items.

const FEEDS_BY_URL: Readonly<Record<string, FixtureFeed>> = {
  "https://www.psychologytoday.com/us/front/feed": PSYCHOLOGY_FEED,
  "https://greatergood.berkeley.edu/site/rss/articles": GREATER_GOOD_FEED,
  "https://nextjs.org/feed.xml": NEXTJS_FEED,
  "https://dev.to/feed/tag/webdev": DEVTO_WEBDEV_FEED,
};
const FEED_POOL: readonly FixtureFeed[] = [
  PSYCHOLOGY_FEED,
  GREATER_GOOD_FEED,
  CALM_LIVING_FEED,
  NEXTJS_FEED,
  DEVTO_WEBDEV_FEED,
  FREELANCE_BUSINESS_FEED,
];

// Keyed by `<hl>:<lowercased query>`; also serves Google News URLs pasted as RSS feeds.
const NEWS_BY_QUERY: Readonly<Record<string, FixtureNews>> = {
  "en:stress anxiety self-care": NEWS_SELF_CARE,
  "en:new research stress relief habits": NEWS_STRESS_RESEARCH,
  "en:simple anxiety coping techniques": NEWS_ANXIETY_COPING,
  "en:ai tools developers": NEWS_AI_TOOLS,
  "en:new ai coding tools this week": NEWS_AI_TOOLS,
  "en:freelance web developer tips": NEWS_FREELANCE_TIPS,
};
const NEWS_POOL: Readonly<Record<string, readonly FixtureNews[]>> = {
  en: [NEWS_STRESS_RESEARCH, NEWS_ANXIETY_COPING, NEWS_SELF_CARE, NEWS_AI_TOOLS, NEWS_FREELANCE_TIPS],
  uk: [NEWS_UK_WELLNESS, NEWS_UK_FREELANCE],
};

const SUBREDDITS_BY_NAME: Readonly<Record<string, FixtureSubreddit>> = {
  anxiety: SUBREDDIT_ANXIETY,
  selfcare: SUBREDDIT_SELFCARE,
  mindfulness: SUBREDDIT_MINDFULNESS,
  webdev: SUBREDDIT_WEBDEV,
  freelance: SUBREDDIT_FREELANCE,
  nextjs: SUBREDDIT_NEXTJS,
};
const SUBREDDIT_POOL: readonly FixtureSubreddit[] = Object.values(SUBREDDITS_BY_NAME);

// FNV-1a: stable across runs and platforms.
const hashOf = (value: string): number => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
};

const pick = <T>(pool: readonly T[], ref: string): T => {
  const item = pool[hashOf(ref) % pool.length];
  if (item === undefined) throw new Error("empty fixture pool");
  return item;
};

type FixtureBody = { body: string; contentType: string };

const xml = (body: string): FixtureBody => ({ body, contentType: "application/rss+xml; charset=utf-8" });

const REDDIT_PATH = /^\/r\/([^/]+)\/top\.json$/i;

// The canned body for a source URL, rendered with dates relative to `now`.
export const fixtureBodyFor = (url: string, now: Date): FixtureBody => {
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();

  if (host === "news.google.com" && parsed.pathname === "/rss/search") {
    const query = parsed.searchParams.get("q") ?? "";
    const language = parsed.searchParams.get("hl")?.slice(0, 2).toLowerCase() === "uk" ? "uk" : "en";
    const news = NEWS_BY_QUERY[`${language}:${query.toLowerCase()}`] ?? pick(NEWS_POOL[language] ?? [], query);
    return xml(renderGoogleNews(query, news, now));
  }

  const reddit = host.endsWith("reddit.com") ? REDDIT_PATH.exec(parsed.pathname) : null;
  if (reddit?.[1]) {
    const name = decodeURIComponent(reddit[1]);
    const known = SUBREDDITS_BY_NAME[name.toLowerCase()];
    const subreddit = known ?? { ...pick(SUBREDDIT_POOL, name), name };
    return { body: renderRedditListing(subreddit, now), contentType: "application/json; charset=utf-8" };
  }

  const feed = FEEDS_BY_URL[url] ?? pick(FEED_POOL, url);
  return xml(renderFeed(feed, now));
};

export const createFixtureFetch =
  (now: Date): FetchLike =>
  async (url) => {
    const { body, contentType } = fixtureBodyFor(url, now);
    return new Response(body, { status: 200, headers: { "content-type": contentType } });
  };
