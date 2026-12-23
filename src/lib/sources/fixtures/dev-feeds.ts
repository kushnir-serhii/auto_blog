import type { FixtureFeed } from "@/lib/sources/fixtures/fixture-types";

// Freelancer niche (web development, AI tools, freelancing). Near-duplicates on purpose: the
// Next.js release appears in both feeds (same URL, utm params on one); the AI-assistants story also
// appears in Google News under another headline.

export const NEXTJS_FEED: FixtureFeed = {
  format: "atom",
  title: "Next.js Blog",
  link: "https://nextjs.org/blog",
  stories: [
    {
      title: "Next.js 16.5",
      url: "https://nextjs.org/blog/next-16-5",
      summary: "Faster dev server restarts, stable partial prerendering for dynamic routes, and new caching defaults for <code>fetch</code>.",
      ageHours: 18,
    },
    {
      title: "Building Forms With Server Actions: Patterns We Recommend",
      url: "https://nextjs.org/blog/server-actions-form-patterns",
      summary: "Validation, pending states and error messages for forms that post to server actions.",
      ageHours: 60,
    },
    {
      title: "Next.js Conf 2026 Recap",
      url: "https://nextjs.org/blog/next-conf-2026",
      summary: "Talks, demos and what is next for the framework.",
      ageHours: 200,
    },
  ],
};

export const DEVTO_WEBDEV_FEED: FixtureFeed = {
  format: "rss",
  title: "DEV Community: webdev",
  link: "https://dev.to/t/webdev",
  stories: [
    {
      title: "Next.js 16.5 is out: what changed for caching",
      url: "https://nextjs.org/blog/next-16-5?utm_source=devto&utm_medium=rss",
      summary: "A quick tour of the new caching defaults and how to opt out per route.",
      ageHours: 10,
    },
    {
      title: "Are AI assistants really writing 30% of our code?",
      url: "https://dev.to/marta_codes/are-ai-assistants-really-writing-30-of-our-code-4k2p",
      summary: "I tracked a month of my own commits to see how much of the code an assistant actually wrote &amp; how much I rewrote.",
      ageHours: 7,
    },
    {
      title: "How I Price Landing Pages as a Solo Developer",
      url: "https://dev.to/olek_builds/how-i-price-landing-pages-as-a-solo-developer-1b9c",
      summary: "Fixed packages, a clear scope and one round of revisions: the pricing setup that stopped my projects from dragging on.",
      ageHours: 28,
    },
    {
      title: "CSS anchor positioning is finally everywhere",
      url: "https://dev.to/frontend_fox/css-anchor-positioning-is-finally-everywhere-7d1e",
      summary: "Tooltips and popovers without JavaScript positioning libraries.",
      ageHours: 40,
    },
    {
      title: "My portfolio checklist for 2027",
      url: "https://dev.to/nina_designs/my-portfolio-checklist-for-2027-2f8a",
      summary: "Case studies over screenshots, a clear contact button and real client quotes.",
      ageHours: null,
    },
  ],
};

export const FREELANCE_BUSINESS_FEED: FixtureFeed = {
  format: "rss",
  title: "Solo Studio — Freelance Business",
  link: "https://solo-studio.example",
  stories: [
    {
      title: "Value-Based Pricing for Web Projects: A Practical Start",
      url: "https://solo-studio.example/articles/value-based-pricing-web-projects",
      summary: "Ask what the site is worth to the client's business before you quote hours.",
      ageHours: 15,
    },
    {
      title: "Writing a Proposal Clients Read to the End",
      url: "https://solo-studio.example/articles/proposal-clients-read",
      summary: "Lead with the problem, show one relevant case, keep the price on page one.",
      ageHours: 34,
    },
    {
      title: "Scope Creep Scripts: What to Say When the Brief Grows",
      url: "https://solo-studio.example/articles/scope-creep-scripts",
      summary: "Friendly, firm replies for &ldquo;just one more page&rdquo; requests.",
      ageHours: 52,
    },
  ],
};
