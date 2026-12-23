import type { FixtureSubreddit } from "@/lib/sources/fixtures/fixture-types";

// Reddit top-of-the-day listings. Each listing has a stickied or over_18 post the fetcher must skip.
// Personal experiences only, no medical advice.

export const SUBREDDIT_ANXIETY: FixtureSubreddit = {
  name: "Anxiety",
  posts: [
    {
      id: "fx1a01",
      title: "Weekly check-in thread: how are you doing this week?",
      selftext: "Share a win, a struggle or just say hi.",
      ageHours: 3,
      stickied: true,
    },
    {
      id: "fx1a02",
      title: "Putting my phone in the kitchen at night changed my evenings",
      selftext: "I used to scroll until 2am and wake up already on edge. Two weeks of charging it in the kitchen and I actually read before bed now.",
      ageHours: 6,
    },
    {
      id: "fx1a03",
      title: "What do you do in the 10 minutes before a hard meeting?",
      selftext: "Looking for small things that help you feel steadier. I usually walk around the block.",
      ageHours: 11,
    },
    {
      id: "fx1a04",
      title: "Small win: I made the phone call I'd been avoiding for a month",
      selftext: "It took five minutes. The dread lasted thirty days. Writing it down so I remember next time.",
      ageHours: 17,
    },
  ],
};

export const SUBREDDIT_SELFCARE: FixtureSubreddit = {
  name: "selfcare",
  posts: [
    {
      id: "fx1s01",
      title: "Tried taking 5-minute breaks every hour for a week — I feel way less frazzled",
      selftext: "Set a timer, stood up, looked out the window, refilled water. By Friday I wasn't exhausted at 6pm for once.",
      ageHours: 5,
    },
    {
      id: "fx1s02",
      title: "My cheap winter evening routine (tea, lamp, one chapter)",
      selftext: "Nothing fancy, but doing the same three things every night makes it easier to stop working.",
      ageHours: 13,
    },
    {
      id: "fx1s03",
      title: "This list of 50 free self-care ideas",
      selftext: "",
      url: "https://calm-living.example/notes/fifty-free-self-care-ideas",
      ageHours: 20,
    },
  ],
};

export const SUBREDDIT_MINDFULNESS: FixtureSubreddit = {
  name: "Mindfulness",
  posts: [
    {
      id: "fx1m01",
      title: "Noticing three sounds when I feel rushed — simple but it works for me",
      selftext: "I stop, name three things I can hear, then carry on. It takes ten seconds.",
      ageHours: 8,
    },
    {
      id: "fx1m02",
      title: "Mindful dishwashing sounds silly but has become my favourite part of the day",
      selftext: "Warm water, no podcast, just the dishes.",
      ageHours: 15,
    },
    {
      id: "fx1m03",
      title: "Daily practice thread",
      selftext: "Post what you practiced today.",
      ageHours: 2,
      stickied: true,
    },
  ],
};

export const SUBREDDIT_WEBDEV: FixtureSubreddit = {
  name: "webdev",
  posts: [
    {
      id: "fx1w01",
      title: "Monthly Getting Started / Web Dev Career Thread",
      selftext: "Ask your career questions here.",
      ageHours: 4,
      stickied: true,
    },
    {
      id: "fx1w02",
      title: "Our team measured how much code the AI assistant really writes",
      selftext: "We tagged a month of PRs. Roughly a quarter of merged lines started as suggestions, but most were edited before merge.",
      ageHours: 9,
    },
    {
      id: "fx1w03",
      title: "Anchor positioning replaced 4kb of tooltip JS on our site",
      selftext: "Browser support is finally good enough. Here is the before / after.",
      ageHours: 16,
    },
    {
      id: "fx1w04",
      title: "Showoff Saturday: a booking site for a local bakery",
      selftext: "",
      url: "https://bakery-demo.example",
      ageHours: 22,
    },
  ],
};

export const SUBREDDIT_FREELANCE: FixtureSubreddit = {
  name: "freelance",
  posts: [
    {
      id: "fx1f01",
      title: "Raised my rates 25% and lost zero clients",
      selftext: "Sent a notice 60 days ahead with a short note on what improved this year. Everyone stayed; one client even sent more work.",
      ageHours: 7,
    },
    {
      id: "fx1f02",
      title: "Client wants 'just a small change' every week — how do you handle it?",
      selftext: "Fixed-price site, launched in October. The small changes keep coming.",
      ageHours: 12,
    },
    {
      id: "fx1f03",
      title: "Client horror stories megathread (language warning)",
      selftext: "Vent here.",
      ageHours: 18,
      over18: true,
    },
    {
      id: "fx1f04",
      title: "First retainer signed! How do you structure monthly hours?",
      selftext: "10 hours a month for maintenance and small features. Do you roll over unused hours?",
      ageHours: 26,
    },
  ],
};

export const SUBREDDIT_NEXTJS: FixtureSubreddit = {
  name: "nextjs",
  posts: [
    {
      id: "fx1n01",
      title: "Upgraded to 16.5 — dev server restarts are noticeably faster",
      selftext: "Mid-size app, about 200 routes. Restarts went from ~9s to ~3s.",
      ageHours: 14,
    },
    {
      id: "fx1n02",
      title: "Server actions + zod: how do you show field errors?",
      selftext: "Returning issues from the action and mapping them to inputs feels clunky. What is your pattern?",
      ageHours: 21,
    },
    {
      id: "fx1n03",
      title: "Weekly Help Thread",
      selftext: "Ask anything.",
      ageHours: 1,
      stickied: true,
    },
  ],
};
