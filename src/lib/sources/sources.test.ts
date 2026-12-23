import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Sources } from "@/features/brands/schemas";
import { getScoutSourcesMode } from "@/lib/env";
import { dropDuplicateItems, fetchAllSources, ITEMS_PER_SOURCE_MAX, selectRecent } from "@/lib/sources/fetch-all-sources";
import { fetchGoogleNews, googleNewsUrl } from "@/lib/sources/fetch-google-news";
import { fetchRss } from "@/lib/sources/fetch-rss";
import { fetchSubreddit, subredditUrl } from "@/lib/sources/fetch-subreddit";
import { fetchText, SOURCE_USER_AGENT } from "@/lib/sources/fetch-text";
import type { FetchLike } from "@/lib/sources/fetch-text";
import { createFixtureFetch } from "@/lib/sources/fixtures";
import { CALM_LIVING_FEED } from "@/lib/sources/fixtures/wellness-feeds";
import { renderFeed } from "@/lib/sources/fixtures/render";
import type { FixtureStory } from "@/lib/sources/fixtures/fixture-types";
import { normalizeTitle, normalizeUrl } from "@/lib/sources/normalize";
import { parseFeed } from "@/lib/sources/parse-feed";
import { toPlainText } from "@/lib/sources/plain-text";
import { SourceFetchError } from "@/lib/sources/source-fetch-error";
import type { SourceItem } from "@/lib/sources/source-item";

const NOW = new Date("2026-12-23T12:00:00Z");
const HOUR = 60 * 60 * 1000;

const PSYCHOLOGY_URL = "https://www.psychologytoday.com/us/front/feed";
const GREATER_GOOD_URL = "https://greatergood.berkeley.edu/site/rss/articles";

// The two seed brands' default sources (src/lib/db/owner.ts).
const CALMISU_SOURCES: Sources = {
  rss: [
    PSYCHOLOGY_URL,
    GREATER_GOOD_URL,
    "https://news.google.com/rss/search?q=stress+anxiety+self-care&hl=en-US&gl=US&ceid=US:en",
  ],
  subreddits: ["Anxiety", "selfcare", "Mindfulness"],
  queries: ["new research stress relief habits", "simple anxiety coping techniques"],
};
const FREELANCER_SOURCES: Sources = {
  rss: [
    "https://news.google.com/rss/search?q=AI+tools+developers&hl=en-US&gl=US&ceid=US:en",
    "https://nextjs.org/feed.xml",
    "https://dev.to/feed/tag/webdev",
  ],
  subreddits: ["webdev", "freelance", "nextjs"],
  queries: ["new AI coding tools this week", "freelance web developer tips"],
};

const fixtureFetch = (): FetchLike => createFixtureFetch(NOW);

const respond = (body: string, status = 200): Response => new Response(body, { status });

// A fetch that answers per URL; unknown URLs → 404.
const routes =
  (table: Record<string, (init: RequestInit) => Response | Promise<Response>>): FetchLike =>
  async (url, init) =>
    table[url]?.(init) ?? respond("not found", 404);

// Never answers; rejects when the request's signal aborts (the fetcher's timeout).
const hanging: FetchLike = (_url, init) =>
  new Promise((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  });

const rssOf = (stories: FixtureStory[]): string =>
  renderFeed({ format: "rss", title: "Test feed", link: "https://feed.example", stories }, NOW);

const story = (n: number, ageHours: number | null): FixtureStory => ({
  title: `Story number ${n}`,
  url: `https://feed.example/stories/${n}`,
  summary: `Summary ${n}`,
  ageHours,
});

const item = (title: string, url: string, kind: SourceItem["source"]["kind"] = "rss"): SourceItem => ({
  title,
  url,
  summary: "",
  publishedAt: NOW,
  publisher: null,
  source: { kind, ref: "ref" },
});

const expectSourceError = async (promise: Promise<unknown>, code: SourceFetchError["code"]): Promise<void> => {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SourceFetchError);
  expect(error).toMatchObject({ code });
};

describe("source fetchers", () => {
  beforeEach(() => {
    vi.stubEnv("SCOUT_SOURCES", undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("RSS 2.0", () => {
    it("parses the fixture feed: plain-text summaries, dates, source ref", async () => {
      const items = await fetchRss(PSYCHOLOGY_URL, { fetch: fixtureFetch() });
      expect(items).toHaveLength(5);
      const first = items[0];
      expect(first?.title).toBe("Why Your Phone Keeps You Up: The Bedtime Scrolling Loop");
      expect(first?.url).toBe("https://www.psychologytoday.com/us/blog/rest-and-reset/202612/why-your-phone-keeps-you-up");
      expect(first?.summary).not.toMatch(/<|&mdash;|&ldquo;/);
      expect(first?.summary).toContain("— a charging spot");
      expect(first?.summary).toContain("“screens off”");
      expect(first?.publishedAt?.getTime()).toBe(Math.floor((NOW.getTime() - 5 * HOUR) / 1000) * 1000);
      expect(first?.source).toEqual({ kind: "rss", ref: PSYCHOLOGY_URL });
      expect(first?.publisher).toBeNull();
    });

    it("handles CDATA titles, entities, guid-only links, dc:date and drops items without a link", () => {
      const xml = `<?xml version="1.0"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel><title>T</title>
    <item><title><![CDATA[Calm & <b>Quiet</b> Evenings]]></title><guid>https://feed.example/a</guid>
      <content:encoded><![CDATA[<p>Hello&nbsp;there &amp; welcome<script>alert(1)</script></p>]]></content:encoded>
      <dc:date>2026-12-22T10:00:00Z</dc:date></item>
    <item><title>Tom &amp; Jerry&#8217;s guide</title><link>https://feed.example/b</link><pubDate>not a date</pubDate></item>
    <item><title>No link here</title></item>
    <item><link>https://feed.example/untitled</link></item>
  </channel>
</rss>`;
      const items = parseFeed(xml, { kind: "rss", ref: "https://feed.example/rss" });
      expect(items.map((entry) => entry.title)).toEqual(["Calm & Quiet Evenings", "Tom & Jerry’s guide"]);
      expect(items[0]?.url).toBe("https://feed.example/a");
      expect(items[0]?.summary).toBe("Hello there & welcome");
      expect(items[0]?.publishedAt?.toISOString()).toBe("2026-12-22T10:00:00.000Z");
      expect(items[1]?.publishedAt).toBeNull();
    });

    it("cuts summaries to 500 characters of plain text", () => {
      const long = toPlainText(`<p>${"calm ".repeat(300)}</p>`, 500);
      expect(long.length).toBeLessThanOrEqual(500);
      expect(long.endsWith("…")).toBe(true);
    });

    it("parses RSS 1.0 (RDF)", async () => {
      const fetchRdf = routes({ "https://calm-living.example/rdf": () => respond(renderFeed(CALM_LIVING_FEED, NOW)) });
      const items = await fetchRss("https://calm-living.example/rdf", { fetch: fetchRdf });
      expect(items).toHaveLength(3);
      expect(items[0]?.title).toBe("Burnout Isn't Laziness: Signs You Need a Real Break");
      expect(items[0]?.publishedAt?.getTime()).toBe(NOW.getTime() - 12 * HOUR);
      expect(items[2]?.publishedAt).toBeNull();
    });
  });

  describe("Atom", () => {
    it("parses the fixture feed and picks the alternate link", async () => {
      const items = await fetchRss(GREATER_GOOD_URL, { fetch: fixtureFetch() });
      expect(items).toHaveLength(4);
      expect(items[0]?.title).toBe("Short “Micro-Breaks” During the Workday Linked to Lower Stress, Survey Finds");
      expect(items[0]?.url).toBe("https://greatergood.berkeley.edu/article/item/micro_breaks_workday_stress");
      expect(items[0]?.summary).toMatch(/^Office workers who stepped away/);
      expect(items[0]?.publishedAt?.getTime()).toBe(NOW.getTime() - 8 * HOUR);
    });

    it("uses a link without rel, else the id when it is a URL", () => {
      const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><title>T</title>
        <entry><title>One</title><link href="https://feed.example/one"/><updated>2026-12-22T00:00:00Z</updated></entry>
        <entry><title>Two</title><id>https://feed.example/two</id><content type="html">&lt;p&gt;Body&lt;/p&gt;</content></entry>
      </feed>`;
      const items = parseFeed(xml, { kind: "rss", ref: "https://feed.example/atom" });
      expect(items.map((entry) => [entry.url, entry.summary])).toEqual([
        ["https://feed.example/one", ""],
        ["https://feed.example/two", "Body"],
      ]);
    });
  });

  describe("Google News", () => {
    it("builds the search URL per language", () => {
      expect(googleNewsUrl("calm & sleep", "en")).toBe(
        "https://news.google.com/rss/search?q=calm%20%26%20sleep&hl=en&gl=US&ceid=US:en",
      );
      expect(googleNewsUrl("вигорання", "uk")).toBe(
        `https://news.google.com/rss/search?q=${encodeURIComponent("вигорання")}&hl=uk&gl=UA&ceid=UA:uk`,
      );
    });

    it("parses the fixture: clean titles, publisher split off, query as ref", async () => {
      const spy = vi.fn(fixtureFetch());
      const items = await fetchGoogleNews("simple anxiety coping techniques", "en", { fetch: spy });
      expect(spy).toHaveBeenCalledWith(googleNewsUrl("simple anxiety coping techniques", "en"), expect.anything());
      expect(items).toHaveLength(4);
      expect(items[0]).toMatchObject({
        title: "Grounding tricks people use before a big presentation",
        publisher: "Mindful Daily",
        summary: "",
        source: { kind: "queries", ref: "simple anxiety coping techniques" },
      });
      expect(items.every((entry) => !entry.title.includes(" - "))).toBe(true);
    });

    it("serves Ukrainian results for a Ukrainian query", async () => {
      const items = await fetchGoogleNews("тривога", "uk", { fetch: fixtureFetch() });
      expect(items.length).toBeGreaterThan(0);
      expect(items.every((entry) => /[а-яіїєґ]/i.test(entry.title) && entry.publisher !== null)).toBe(true);
    });

    it("cleans titles of a Google News URL added as an RSS feed", async () => {
      const url = CALMISU_SOURCES.rss[2] ?? "";
      const items = await fetchRss(url, { fetch: fixtureFetch() });
      expect(items[0]).toMatchObject({
        title: "How to build a wind-down routine that actually sticks",
        publisher: "Calm Matters",
        source: { kind: "rss", ref: url },
      });
    });
  });

  describe("Reddit", () => {
    it("parses the fixture listing, skips stickied posts, links to the permalink", async () => {
      const spy = vi.fn(fixtureFetch());
      const items = await fetchSubreddit("Anxiety", { fetch: spy });
      expect(spy).toHaveBeenCalledWith("https://www.reddit.com/r/Anxiety/top.json?t=day&limit=10&raw_json=1", expect.anything());
      expect(subredditUrl("Anxiety")).toBe("https://www.reddit.com/r/Anxiety/top.json?t=day&limit=10&raw_json=1");
      expect(items).toHaveLength(3);
      expect(items.some((entry) => entry.title.startsWith("Weekly check-in"))).toBe(false);
      expect(items[0]?.url).toMatch(/^https:\/\/www\.reddit\.com\/r\/Anxiety\/comments\/fx1a02\//);
      expect(items[0]?.summary).toMatch(/^I used to scroll until 2am/);
      expect(items[0]?.publishedAt?.getTime()).toBe(NOW.getTime() - 6 * HOUR);
      expect(items[0]?.source).toEqual({ kind: "subreddits", ref: "Anxiety" });
    });

    it("skips over_18 posts and puts a link post's URL in the summary", async () => {
      const freelance = await fetchSubreddit("freelance", { fetch: fixtureFetch() });
      expect(freelance.some((entry) => entry.title.includes("horror"))).toBe(false);
      const selfcare = await fetchSubreddit("selfcare", { fetch: fixtureFetch() });
      expect(selfcare.find((entry) => entry.title.includes("50 free"))?.summary).toBe(
        "Link: https://calm-living.example/notes/fifty-free-self-care-ideas",
      );
    });

    it("rejects invalid JSON and a non-listing body", async () => {
      await expectSourceError(fetchSubreddit("Anxiety", { fetch: async () => respond("<html>blocked</html>") }), "parse");
      await expectSourceError(fetchSubreddit("Anxiety", { fetch: async () => respond('{"error":403}') }), "parse");
    });
  });

  describe("HTTP", () => {
    it("sends the generic User-Agent", async () => {
      const spy = vi.fn(fixtureFetch());
      await fetchRss(PSYCHOLOGY_URL, { fetch: spy });
      const init = spy.mock.calls[0]?.[1];
      expect(new Headers(init?.headers).get("user-agent")).toBe(SOURCE_USER_AGENT);
      expect(init?.signal).toBeInstanceOf(AbortSignal);
    });

    it("types non-2xx, broken XML, non-feeds, oversized bodies and timeouts", async () => {
      await expectSourceError(fetchRss("https://feed.example/500", { fetch: async () => respond("oops", 500) }), "http");
      await expectSourceError(fetchRss("https://feed.example/x", { fetch: async () => respond("<rss><channel><item>") }), "parse");
      await expectSourceError(fetchRss("https://feed.example/x", { fetch: async () => respond("<html><body>hi</body></html>") }), "parse");
      await expectSourceError(fetchText("https://feed.example/big", "*/*", { fetch: async () => respond("x".repeat(5_000)), maxBytes: 1_000 }), "too_large");
      await expectSourceError(fetchRss("https://feed.example/slow", { fetch: hanging, timeoutMs: 20 }), "timeout");
      await expectSourceError(
        fetchRss("https://feed.example/down", {
          fetch: async () => {
            throw new TypeError("fetch failed");
          },
        }),
        "network",
      );
    });
  });

  describe("fetchAllSources", () => {
    it("reports broken, failing and slow sources while the others return", async () => {
      const fetchMixed = routes({
        "https://feed.example/good": () => respond(rssOf([story(1, 2), story(2, 3)])),
        "https://feed.example/500": () => respond("server error", 500),
        "https://feed.example/broken": () => respond("<rss><channel><item><title>cut off"),
        "https://feed.example/slow": (init) => hanging("https://feed.example/slow", init),
        [subredditUrl("Anxiety")]: () => fixtureFetch()(subredditUrl("Anxiety"), {}),
      });
      const result = await fetchAllSources(
        {
          rss: ["https://feed.example/good", "https://feed.example/500", "https://feed.example/broken", "https://feed.example/slow"],
          subreddits: ["Anxiety"],
          queries: [],
        },
        { languages: ["en"], now: NOW, mode: "live", fetch: fetchMixed, timeoutMs: 30 },
      );

      expect(result.mode).toBe("live");
      expect(result.failures.map((failure) => [failure.ref, failure.code])).toEqual([
        ["https://feed.example/500", "http"],
        ["https://feed.example/broken", "parse"],
        ["https://feed.example/slow", "timeout"],
      ]);
      expect(result.failures[0]?.reason).toBe("HTTP 500");
      expect(result.items).toHaveLength(5);
      expect(result.perSource.map((stat) => [stat.ref, stat.count])).toEqual([
        ["https://feed.example/good", 2],
        ["https://feed.example/500", 0],
        ["https://feed.example/broken", 0],
        ["https://feed.example/slow", 0],
        ["Anxiety", 3],
      ]);
      expect(result.perSource.every((stat) => stat.ms >= 0)).toBe(true);
    });

    it("keeps the last 3 days (and undated items), newest first, at most 10 per source", async () => {
      const many = [...Array.from({ length: 12 }, (_, index) => story(index, 70 - index * 5)), story(98, 73), story(99, null)];
      const few = [story(201, 80), story(202, null), story(203, 1), story(204, 71.9)];
      const fetchFeeds = routes({
        "https://feed.example/many": () => respond(rssOf(many)),
        "https://feed.example/few": () => respond(rssOf(few)),
      });
      const result = await fetchAllSources(
        { rss: ["https://feed.example/many", "https://feed.example/few"], subreddits: [], queries: [] },
        { languages: ["en"], now: NOW, mode: "live", fetch: fetchFeeds },
      );

      const fromMany = result.items.filter((entry) => entry.source.ref === "https://feed.example/many");
      expect(fromMany).toHaveLength(ITEMS_PER_SOURCE_MAX);
      expect(fromMany.map((entry) => entry.title)).toEqual(
        [11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((n) => `Story number ${n}`),
      );
      const fromFew = result.items.filter((entry) => entry.source.ref === "https://feed.example/few");
      expect(fromFew.map((entry) => entry.title)).toEqual(["Story number 203", "Story number 204", "Story number 202"]);
    });

    it("selectRecent keeps undated items after dated ones", () => {
      const undated = { ...item("Undated", "https://a.example/u"), publishedAt: null };
      const old = { ...item("Old", "https://a.example/o"), publishedAt: new Date(NOW.getTime() - 80 * HOUR) };
      const fresh = item("Fresh", "https://a.example/f");
      expect(selectRecent([undated, old, fresh], NOW).map((entry) => entry.title)).toEqual(["Fresh", "Undated"]);
    });

    it("queries use the brand's first language", async () => {
      const spy = vi.fn(fixtureFetch());
      await fetchAllSources({ rss: [], subreddits: [], queries: ["вигорання"] }, { languages: ["uk", "en"], now: NOW, mode: "live", fetch: spy });
      expect(spy).toHaveBeenCalledWith(googleNewsUrl("вигорання", "uk"), expect.anything());
    });
  });

  describe("dedupe", () => {
    it("normalizes URLs: host case, www, hash, utm_* params, trailing slash, scheme", () => {
      expect(normalizeUrl("HTTP://WWW.Example.com/Blog/Post/?utm_source=rss&b=2&a=1#top")).toBe("https://example.com/Blog/Post?a=1&b=2");
      expect(normalizeUrl("https://example.com/blog/post")).toBe(normalizeUrl("https://www.example.com/blog/post/?utm_medium=email&fbclid=x"));
      expect(normalizeUrl("https://example.com/")).toBe("https://example.com");
      expect(normalizeUrl("https://example.com/a?id=1")).not.toBe(normalizeUrl("https://example.com/a?id=2"));
      expect(normalizeUrl("  Not A URL ")).toBe("not a url");
    });

    it("normalizes titles: case, punctuation, quotes, whitespace, Cyrillic", () => {
      expect(normalizeTitle("How to Build a Wind-Down Routine That Actually Sticks")).toBe(
        normalizeTitle("how to build a wind‑down routine — that actually sticks!"),
      );
      expect(normalizeTitle("Don’t   panic: “Calm” works")).toBe("dont panic calm works");
      expect(normalizeTitle("Як не вигоріти? Поради")).toBe("як не вигоріти поради");
    });

    it("drops repeats by URL or title across sources, first one wins", () => {
      const kept = dropDuplicateItems([
        item("Next.js 16.5", "https://nextjs.org/blog/next-16-5"),
        item("Next.js 16.5 is out", "https://nextjs.org/blog/next-16-5?utm_source=devto"),
        item("Raised my rates", "https://www.reddit.com/r/freelance/comments/1/", "subreddits"),
        item("RAISED my rates!", "https://other.example/rates", "queries"),
        item("Something new", "https://other.example/new"),
      ]);
      expect(kept.map((entry) => entry.title)).toEqual(["Next.js 16.5", "Raised my rates", "Something new"]);
    });

    it("drops the fixtures' repeated stories for both seed brands", async () => {
      const calmisu = await fetchAllSources(CALMISU_SOURCES, { languages: ["en"], now: NOW });
      const windDown = calmisu.items.filter((entry) => normalizeTitle(entry.title).includes("wind down routine that actually sticks"));
      expect(windDown).toHaveLength(1);
      expect(windDown[0]?.source.ref).toBe(PSYCHOLOGY_URL);

      const freelancer = await fetchAllSources(FREELANCER_SOURCES, { languages: ["en", "uk"], now: NOW });
      const release = freelancer.items.filter((entry) => normalizeUrl(entry.url) === "https://nextjs.org/blog/next-16-5");
      expect(release).toHaveLength(1);
      // The AI-tools query returns the same Google News items as the AI-tools feed.
      const query = freelancer.perSource.find((stat) => stat.ref === "new AI coding tools this week");
      expect(query?.count).toBeGreaterThan(0);
      expect(freelancer.items.some((entry) => entry.source.ref === "new AI coding tools this week")).toBe(false);
    });
  });

  describe("fixture mode", () => {
    it("is the default: only the literal `live` fetches", () => {
      expect(getScoutSourcesMode()).toBe("fixture");
      vi.stubEnv("SCOUT_SOURCES", "true");
      expect(getScoutSourcesMode()).toBe("fixture");
      vi.stubEnv("SCOUT_SOURCES", " live ");
      expect(getScoutSourcesMode()).toBe("live");
    });

    it("never calls the injected fetch with SCOUT_SOURCES unset", async () => {
      const spy = vi.fn<FetchLike>(async () => respond("should not be called", 500));
      const result = await fetchAllSources(CALMISU_SOURCES, { languages: ["en"], now: NOW, fetch: spy });
      expect(spy).not.toHaveBeenCalled();
      expect(result.mode).toBe("fixture");
      expect(result.failures).toEqual([]);
      expect(result.perSource).toHaveLength(8);
      expect(result.perSource.every((stat) => stat.count > 0)).toBe(true);
      expect(result.items.length).toBeGreaterThan(20);
      // Fixture dates follow `now`, so the window keeps them on any day.
      const later = await fetchAllSources(CALMISU_SOURCES, { languages: ["en"], now: new Date("2030-06-01T00:00:00Z"), fetch: spy });
      expect(later.items).toHaveLength(result.items.length);
      expect(spy).not.toHaveBeenCalled();
    });

    it("gives unknown sources deterministic, distinct fixtures", async () => {
      const sources: Sources = {
        rss: ["https://blog-one.example/feed", "https://blog-two.example/rss.xml", "https://blog-three.example/atom"],
        subreddits: ["CasualConversation"],
        queries: ["morning routine ideas"],
      };
      const first = await fetchAllSources(sources, { languages: ["en"], now: NOW });
      const second = await fetchAllSources(sources, { languages: ["en"], now: NOW });
      expect(first.items).toEqual(second.items);
      expect(first.failures).toEqual([]);
      expect(first.items.find((entry) => entry.source.kind === "subreddits")?.url).toMatch(/\/r\/CasualConversation\//);
    });
  });
});
