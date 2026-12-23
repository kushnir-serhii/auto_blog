import type { FixtureNews } from "@/lib/sources/fixtures/fixture-types";

// Google News search results. Publishers are fictional. Near-duplicates on purpose (see
// wellness-feeds.ts / dev-feeds.ts / subreddits.ts): micro-breaks, bedtime scrolling, wind-down
// routine (same headline), AI assistants writing code, freelancers raising rates.

const gn = (slug: string): string => `https://news.google.com/rss/articles/CBMi${slug}?oc=5`;

export const NEWS_STRESS_RESEARCH: FixtureNews = {
  stories: [
    {
      title: "Five-minute breaks may ease work stress, new survey suggests",
      publisher: "The Daily Mind",
      url: gn("FiveMinuteBreaksWorkStress"),
      summary: "",
      ageHours: 6,
    },
    {
      title: "Bedtime scrolling and sleep: what researchers are learning",
      publisher: "Sleep Review Weekly",
      url: gn("BedtimeScrollingSleepResearch"),
      summary: "",
      ageHours: 14,
    },
    {
      title: "Workers say four-day weeks leave more time to recharge",
      publisher: "Work Life Review",
      url: gn("FourDayWeekRecharge"),
      summary: "",
      ageHours: 31,
    },
    {
      title: "Study tracks how weekend hobbies affect Monday mood",
      publisher: "Mindful Daily",
      url: gn("WeekendHobbiesMondayMood"),
      summary: "",
      ageHours: 58,
    },
    {
      title: "Survey: most people check email within an hour of waking",
      publisher: "Work Life Review",
      url: gn("EmailAfterWaking"),
      summary: "",
      ageHours: 110,
    },
  ],
};

export const NEWS_ANXIETY_COPING: FixtureNews = {
  stories: [
    {
      title: "Grounding tricks people use before a big presentation",
      publisher: "Mindful Daily",
      url: gn("GroundingTricksPresentation"),
      summary: "",
      ageHours: 9,
    },
    {
      title: "The 5-4-3-2-1 method: why a simple senses exercise is trending",
      publisher: "Calm Matters",
      url: gn("FiveFourThreeTwoOneTrend"),
      summary: "",
      ageHours: 22,
    },
    {
      title: "How writing worries down before bed helps some people switch off",
      publisher: "Sleep Review Weekly",
      url: gn("WorryListBeforeBed"),
      summary: "",
      ageHours: 40,
    },
    {
      title: "Holiday gatherings without the overwhelm: tips from readers",
      publisher: "The Daily Mind",
      url: gn("HolidayGatheringsOverwhelm"),
      summary: "",
      ageHours: 64,
    },
  ],
};

export const NEWS_SELF_CARE: FixtureNews = {
  stories: [
    {
      title: "How to build a wind-down routine that actually sticks",
      publisher: "Calm Matters",
      url: gn("WindDownRoutineSticks"),
      summary: "",
      ageHours: 11,
    },
    {
      title: "Self-care on a budget: ten free ideas for winter evenings",
      publisher: "Mindful Daily",
      url: gn("SelfCareBudgetWinter"),
      summary: "",
      ageHours: 27,
    },
    {
      title: "Why 'doing nothing' is having a moment",
      publisher: "The Daily Mind",
      url: gn("DoingNothingMoment"),
      summary: "",
      ageHours: 45,
    },
  ],
};

export const NEWS_AI_TOOLS: FixtureNews = {
  stories: [
    {
      title: "AI coding assistants now write a third of new code at big firms",
      publisher: "TechWire",
      url: gn("AiAssistantsThirdOfCode"),
      summary: "",
      ageHours: 4,
    },
    {
      title: "New open-source agent reviews pull requests in seconds",
      publisher: "Dev Weekly",
      url: gn("OpenSourceAgentReviewsPRs"),
      summary: "",
      ageHours: 19,
    },
    {
      title: "Browser vendors agree on a common API for on-device AI models",
      publisher: "TechWire",
      url: gn("BrowserOnDeviceAiApi"),
      summary: "",
      ageHours: 37,
    },
    {
      title: "Developers report mixed results with AI-generated tests",
      publisher: "Code Ledger",
      url: gn("AiGeneratedTestsMixed"),
      summary: "",
      ageHours: 55,
    },
  ],
};

export const NEWS_FREELANCE_TIPS: FixtureNews = {
  stories: [
    {
      title: "Freelancers who raise rates yearly keep more clients, survey says",
      publisher: "Freelance Times",
      url: gn("FreelancersRaiseRatesYearly"),
      summary: "",
      ageHours: 13,
    },
    {
      title: "Retainers vs. projects: how solo developers smooth out income",
      publisher: "Freelance Times",
      url: gn("RetainersVsProjects"),
      summary: "",
      ageHours: 29,
    },
    {
      title: "Five portfolio mistakes that cost web designers leads",
      publisher: "Design Desk",
      url: gn("PortfolioMistakesLeads"),
      summary: "",
      ageHours: 47,
    },
    {
      title: "Late invoices: polite follow-up templates that get paid",
      publisher: "Code Ledger",
      url: gn("LateInvoiceTemplates"),
      summary: "",
      ageHours: 70,
    },
  ],
};

export const NEWS_UK_WELLNESS: FixtureNews = {
  stories: [
    {
      title: "Як заспокоїтися перед сном: прості вечірні звички",
      publisher: "Спокійний ранок",
      url: gn("UkCalmBeforeSleep"),
      summary: "",
      ageHours: 7,
    },
    {
      title: "Короткі перерви на роботі допомагають менше втомлюватися — опитування",
      publisher: "Життя і праця",
      url: gn("UkShortBreaksWork"),
      summary: "",
      ageHours: 21,
    },
    {
      title: "Вигорання: коли варто взяти справжню відпустку",
      publisher: "Спокійний ранок",
      url: gn("UkBurnoutRealVacation"),
      summary: "",
      ageHours: 48,
    },
  ],
};

export const NEWS_UK_FREELANCE: FixtureNews = {
  stories: [
    {
      title: "Як фрилансеру підняти ціни і не втратити клієнтів",
      publisher: "Фриланс сьогодні",
      url: gn("UkRaisePricesKeepClients"),
      summary: "",
      ageHours: 10,
    },
    {
      title: "AI-інструменти для розробників: що змінилося цього тижня",
      publisher: "Код і кава",
      url: gn("UkAiToolsThisWeek"),
      summary: "",
      ageHours: 24,
    },
    {
      title: "Портфоліо веб-дизайнера: п'ять порад від замовників",
      publisher: "Фриланс сьогодні",
      url: gn("UkPortfolioTips"),
      summary: "",
      ageHours: 52,
    },
  ],
};
