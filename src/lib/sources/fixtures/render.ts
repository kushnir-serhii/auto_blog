import type { FixtureFeed, FixtureNews, FixtureSubreddit } from "@/lib/sources/fixtures/fixture-types";

// Fixture content → the raw bodies the real services return (RSS 2.0, Atom, RDF, Google News RSS,
// Reddit listing JSON), so fixture mode runs the same parsers as live mode.

const HOUR_MS = 60 * 60 * 1000;

const escapeXml = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const ago = (now: Date, ageHours: number): Date => new Date(now.getTime() - ageHours * HOUR_MS);

const slugOf = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50);

const renderRss = (feed: FixtureFeed, now: Date): string => {
  const items = feed.stories
    .map((story) => {
      const date = story.ageHours === null ? "" : `\n      <pubDate>${ago(now, story.ageHours).toUTCString()}</pubDate>`;
      return `
    <item>
      <title>${escapeXml(story.title)}</title>
      <link>${escapeXml(story.url)}</link>
      <guid isPermaLink="true">${escapeXml(story.url)}</guid>
      <description><![CDATA[<p>${story.summary}</p>]]></description>${date}
    </item>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${escapeXml(feed.title)}</title>
    <link>${escapeXml(feed.link)}</link>
    <atom:link href="${escapeXml(feed.link)}/feed" rel="self" type="application/rss+xml"/>
    <description>${escapeXml(feed.title)}</description>${items}
  </channel>
</rss>`;
};

const renderAtom = (feed: FixtureFeed, now: Date): string => {
  const entries = feed.stories
    .map((story) => {
      const date =
        story.ageHours === null
          ? ""
          : `\n    <published>${ago(now, story.ageHours).toISOString()}</published>\n    <updated>${ago(now, story.ageHours).toISOString()}</updated>`;
      return `
  <entry>
    <title type="html">${escapeXml(story.title)}</title>
    <link rel="replies" type="text/html" href="${escapeXml(story.url)}#comments"/>
    <link rel="alternate" type="text/html" href="${escapeXml(story.url)}"/>
    <id>tag:fixture,2026:${slugOf(story.url)}</id>${date}
    <summary type="html">${escapeXml(`<p>${story.summary}</p>`)}</summary>
  </entry>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${escapeXml(feed.title)}</title>
  <link rel="self" href="${escapeXml(feed.link)}/feed.xml"/>
  <link rel="alternate" href="${escapeXml(feed.link)}"/>
  <id>${escapeXml(feed.link)}</id>
  <updated>${now.toISOString()}</updated>${entries}
</feed>`;
};

const renderRdf = (feed: FixtureFeed, now: Date): string => {
  const items = feed.stories
    .map((story) => {
      const date = story.ageHours === null ? "" : `\n    <dc:date>${ago(now, story.ageHours).toISOString()}</dc:date>`;
      return `
  <item rdf:about="${escapeXml(story.url)}">
    <title>${escapeXml(story.title)}</title>
    <link>${escapeXml(story.url)}</link>
    <description>${escapeXml(story.summary)}</description>${date}
  </item>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel rdf:about="${escapeXml(feed.link)}">
    <title>${escapeXml(feed.title)}</title>
    <link>${escapeXml(feed.link)}</link>
    <description>${escapeXml(feed.title)}</description>
  </channel>${items}
</rdf:RDF>`;
};

export const renderFeed = (feed: FixtureFeed, now: Date): string => {
  switch (feed.format) {
    case "rss":
      return renderRss(feed, now);
    case "atom":
      return renderAtom(feed, now);
    case "rdf":
      return renderRdf(feed, now);
    default: {
      const unreachable: never = feed.format;
      throw new Error(`unknown fixture feed format: ${String(unreachable)}`);
    }
  }
};

// Google News search RSS: "Headline - Publisher" titles, redirect links, a <source> per item.
export const renderGoogleNews = (query: string, news: FixtureNews, now: Date): string => {
  const items = news.stories
    .map((story) => {
      const date = story.ageHours === null ? "" : `\n      <pubDate>${ago(now, story.ageHours).toUTCString()}</pubDate>`;
      const description = `<a href="${story.url}" target="_blank">${escapeXml(story.title)}</a>&nbsp;&nbsp;<font color="#6f6f6f">${escapeXml(story.publisher)}</font>`;
      return `
    <item>
      <title>${escapeXml(`${story.title} - ${story.publisher}`)}</title>
      <link>${escapeXml(story.url)}</link>
      <guid isPermaLink="false">${slugOf(story.url)}</guid>${date}
      <description>${escapeXml(description)}</description>
      <source url="https://${slugOf(story.publisher).replace(/_/g, "")}.example">${escapeXml(story.publisher)}</source>
    </item>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <generator>NFE/5.0</generator>
    <title>${escapeXml(`"${query}" - Google News`)}</title>
    <link>https://news.google.com/search?q=${encodeURIComponent(query)}</link>
    <language>en-US</language>${items}
  </channel>
</rss>`;
};

export const renderRedditListing = (subreddit: FixtureSubreddit, now: Date): string =>
  JSON.stringify({
    kind: "Listing",
    data: {
      after: null,
      dist: subreddit.posts.length,
      children: subreddit.posts.map((post) => {
        const permalink = `/r/${subreddit.name}/comments/${post.id}/${slugOf(post.title)}/`;
        return {
          kind: "t3",
          data: {
            id: post.id,
            subreddit: subreddit.name,
            title: post.title,
            selftext: post.selftext,
            permalink,
            url: post.url ?? `https://www.reddit.com${permalink}`,
            is_self: post.url === undefined,
            created_utc: Math.floor(ago(now, post.ageHours).getTime() / 1000),
            stickied: post.stickied ?? false,
            over_18: post.over18 ?? false,
            score: 100 + post.title.length,
          },
        };
      }),
    },
  });
