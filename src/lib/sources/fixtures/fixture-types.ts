// Fixture content for the source fetchers (SCOUT_SOURCES not `live`). Stories carry an age in hours
// instead of a date: the renderers turn it into a date relative to the run's `now`, so the 3-day
// window keeps them on any day. `ageHours: null` renders an undated item.

export type FixtureStory = {
  title: string;
  url: string;
  summary: string;
  ageHours: number | null;
};

export type FixtureFeed = {
  format: "rss" | "atom" | "rdf";
  title: string;
  link: string;
  stories: readonly FixtureStory[];
};

export type FixtureNewsStory = FixtureStory & { publisher: string };

export type FixtureNews = {
  stories: readonly FixtureNewsStory[];
};

export type FixturePost = {
  id: string;
  title: string;
  selftext: string;
  // External link of a link post; omitted for self posts.
  url?: string;
  ageHours: number;
  stickied?: boolean;
  over18?: boolean;
};

export type FixtureSubreddit = {
  name: string;
  posts: readonly FixturePost[];
};
