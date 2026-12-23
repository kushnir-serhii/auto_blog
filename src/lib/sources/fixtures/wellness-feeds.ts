import type { FixtureFeed } from "@/lib/sources/fixtures/fixture-types";

// Calmisu niche (calm, stress, sleep, burnout). Everyday-wellbeing framing, no medical claims.
// Near-duplicates on purpose: the micro-breaks story and the bedtime-scrolling story also appear in
// Google News and Reddit fixtures under other headlines; the wind-down routine headline repeats
// (different punctuation) in the self-care Google News fixture.

export const PSYCHOLOGY_FEED: FixtureFeed = {
  format: "rss",
  title: "Everyday Psychology — Front",
  link: "https://www.psychologytoday.com/us",
  stories: [
    {
      title: "Why Your Phone Keeps You Up: The Bedtime Scrolling Loop",
      url: "https://www.psychologytoday.com/us/blog/rest-and-reset/202612/why-your-phone-keeps-you-up",
      summary: "Endless feeds are built to keep us engaged, and late at night that can push bedtime later. A few small changes &mdash; a charging spot outside the bedroom, a set &ldquo;screens off&rdquo; time &mdash; help many people wind down.",
      ageHours: 5,
    },
    {
      title: "How to Build a Wind-Down Routine That Actually Sticks",
      url: "https://www.psychologytoday.com/us/blog/calm-habits/202612/how-to-build-a-wind-down-routine",
      summary: "Routines work best when they are short and pleasant. Pick two or three cues &mdash; dim lights, a warm drink, a page of reading &mdash; and repeat them in the same order each evening.",
      ageHours: 20,
    },
    {
      title: "The Quiet Cost of Always Being Available at Work",
      url: "https://www.psychologytoday.com/us/blog/work-life-lab/202612/the-quiet-cost-of-always-being-available",
      summary: "Answering messages at all hours can blur the line between work and rest. Setting clear &ldquo;offline&rdquo; windows is one way people protect their evenings.",
      ageHours: 30,
    },
    {
      title: "Holiday Stress: Small Ways to Make Room for Rest",
      url: "https://www.psychologytoday.com/us/blog/calm-habits/202612/holiday-stress-small-ways-to-make-room-for-rest",
      summary: "Busy seasons fill every gap. Scheduling a short walk or a quiet coffee alone can make the days feel less rushed.",
      ageHours: 44,
    },
    {
      title: "What We Learned From a Year of Journaling Prompts",
      url: "https://www.psychologytoday.com/us/blog/rest-and-reset/202612/a-year-of-journaling-prompts",
      summary: "An older look back at reader journaling habits.",
      ageHours: 120,
    },
  ],
};

export const GREATER_GOOD_FEED: FixtureFeed = {
  format: "atom",
  title: "Greater Good Magazine",
  link: "https://greatergood.berkeley.edu",
  stories: [
    {
      title: "Short &#8220;Micro-Breaks&#8221; During the Workday Linked to Lower Stress, Survey Finds",
      url: "https://greatergood.berkeley.edu/article/item/micro_breaks_workday_stress",
      summary: "Office workers who stepped away for five minutes every hour reported feeling calmer and less drained by the end of the day than those who powered through.",
      ageHours: 8,
    },
    {
      title: "Three Gratitude Practices That Take Under Two Minutes",
      url: "https://greatergood.berkeley.edu/article/item/three_quick_gratitude_practices",
      summary: "Naming one good thing from the day, thanking someone by message, or noticing a small pleasure: tiny habits that readers say lift their mood.",
      ageHours: 26,
    },
    {
      title: "Why Slowing Down Your Breath Feels Calming",
      url: "https://greatergood.berkeley.edu/article/item/why_slow_breathing_feels_calming",
      summary: "Longer exhales are a popular way to settle before a stressful meeting. Here is what people notice when they try it for a week.",
      ageHours: 50,
    },
    {
      title: "Nature Walks and Mood: Notes From a Winter Experiment",
      url: "https://greatergood.berkeley.edu/article/item/nature_walks_winter_mood",
      summary: "Volunteers took a 20-minute walk in a park three times a week and kept a mood diary.",
      ageHours: 66,
    },
  ],
};

export const CALM_LIVING_FEED: FixtureFeed = {
  format: "rdf",
  title: "Calm Living Notes",
  link: "https://calm-living.example",
  stories: [
    {
      title: "Burnout Isn't Laziness: Signs You Need a Real Break",
      url: "https://calm-living.example/notes/burnout-signs-real-break",
      summary: "Feeling flat, irritable and tired even after a weekend off can mean it is time to rethink your workload, not push harder.",
      ageHours: 12,
    },
    {
      title: "A Five-Minute Evening Reset for Busy Parents",
      url: "https://calm-living.example/notes/five-minute-evening-reset",
      summary: "Tidy one surface, put on soft music, take three slow breaths: a reset that fits between bedtime stories and dishes.",
      ageHours: 36,
    },
    {
      title: "Cold Mornings, Warm Habits: Gentle Ways to Start the Day",
      url: "https://calm-living.example/notes/gentle-ways-to-start-the-day",
      summary: "Light, a glass of water and a few stretches before checking the phone.",
      ageHours: null,
    },
  ],
};
