import { z } from "zod";

// Blog draft `content` (007). Mirrors the `calmisu_landing` blog collection
// (`src/content/config.ts`): the publisher (slice 5) writes these fields as frontmatter
// (+ pubDate, draft: false and the author fields from the module config) and `body` below it.
// Pure: no server-only imports.

export const QUIZ_CTAS = ["panic", "anxiety", "racingThoughts", "sleep", "default"] as const;
export type QuizCta = (typeof QUIZ_CTAS)[number];

// Length by search intent (spec 007 → Decided): quick answer 800–1,100 words, explainer / how-to
// 1,200–1,600 (default), complete guide 1,800–2,400. FAQ is not counted.
export const DRAFT_INTENTS = ["quick_answer", "explainer", "guide"] as const;
export type DraftIntent = (typeof DRAFT_INTENTS)[number];

export const DRAFT_TITLE_MAX = 120;
export const DRAFT_DESCRIPTION_MAX = 160;
export const DRAFT_SLUG_MAX = 80;
export const DRAFT_TAG_MAX = 40;
export const DRAFT_TAGS_MIN = 1;
export const DRAFT_TAGS_MAX = 5;
export const DRAFT_FAQ_MAX = 5;
export const DRAFT_FAQ_QUESTION_MAX = 200;
export const DRAFT_FAQ_ANSWER_MAX = 1_500;
export const DRAFT_BODY_MAX = 60_000;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// A line that starts an H1 (`# Title`); the page renders the title as its H1.
const H1_PATTERN = /^\s{0,3}#(?:\s|$)/m;
// The FAQ lives in frontmatter (rendered as an accordion + FAQPage JSON-LD), never as a body section.
const FAQ_HEADING_PATTERN = /^\s{0,3}#{1,6}\s+(?:FAQs?|Frequently asked questions)\s*#*\s*$/im;

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})/;

// For each line of a Markdown text: is it inside a fenced code block (``` or ~~~, the fence lines
// included)? A fence closes with the same character, at least as long, and nothing else on the line;
// an unclosed fence runs to the end (CommonMark).
export const fencedLineMask = (lines: readonly string[]): boolean[] => {
  let open: { char: string; length: number } | null = null;
  return lines.map((line) => {
    if (open) {
      const close = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line);
      if (close?.[1] && close[1][0] === open.char && close[1].length >= open.length) open = null;
      return true;
    }
    const start = FENCE_OPEN.exec(line);
    if (start?.[1]) {
      open = { char: start[1][0] ?? "`", length: start[1].length };
      return true;
    }
    return false;
  });
};

// The text with every line inside a fenced code block blanked (line numbers stay the same).
export const withoutFencedCode = (markdown: string): string => {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const mask = fencedLineMask(lines);
  return lines.map((line, index) => (mask[index] ? "" : line)).join("\n");
};

const text = (label: string, max: number) =>
  z
    .string({ error: `Enter ${label}.` })
    .trim()
    .min(1, `Enter ${label}.`)
    .max(max, `Keep it to ${max} characters or fewer.`);

export const faqItemSchema = z.object({
  question: text("a question", DRAFT_FAQ_QUESTION_MAX),
  answer: text("an answer", DRAFT_FAQ_ANSWER_MAX),
});
export type FaqItem = z.infer<typeof faqItemSchema>;

// Strict: used for what writers produce and owners save.
export const draftContentSchema = z.object({
  title: text("a title", DRAFT_TITLE_MAX),
  description: text("a description", DRAFT_DESCRIPTION_MAX),
  slug: z
    .string({ error: "Enter a slug." })
    .trim()
    .min(1, "Enter a slug.")
    .max(DRAFT_SLUG_MAX, `Keep the slug to ${DRAFT_SLUG_MAX} characters or fewer.`)
    .regex(SLUG_PATTERN, "Use lowercase letters, numbers and single hyphens (e.g. calm-breathing-at-night)."),
  tags: z
    .array(text("a tag", DRAFT_TAG_MAX), { error: "Add at least one tag." })
    .min(DRAFT_TAGS_MIN, "Add at least one tag.")
    .max(DRAFT_TAGS_MAX, `Use at most ${DRAFT_TAGS_MAX} tags.`),
  faq: z.array(faqItemSchema).max(DRAFT_FAQ_MAX, `Use at most ${DRAFT_FAQ_MAX} FAQ items.`),
  quizCta: z.enum(QUIZ_CTAS, { error: "Pick a quiz teaser from the list." }).optional(),
  body: z
    .string({ error: "Write the article body." })
    .trim()
    .min(1, "Write the article body.")
    .max(DRAFT_BODY_MAX, `Keep the body to ${DRAFT_BODY_MAX.toLocaleString("en")} characters or fewer.`)
    .refine((value) => !H1_PATTERN.test(withoutFencedCode(value)), "Remove the H1 (# …) from the body: the title is the page's H1.")
    .refine(
      (value) => !FAQ_HEADING_PATTERN.test(withoutFencedCode(value)),
      'Remove the "FAQ" heading from the body: questions go in the FAQ list.',
    ),
  intent: z.enum(DRAFT_INTENTS, { error: "Pick the search intent." }),
  wordCount: z.number({ error: "Word count must be a number." }).int().min(0),
});
export type DraftContent = z.infer<typeof draftContentSchema>;

// Lenient read of stored `drafts.content` (e.g. `{}` while generating, or rows written before a rule
// changed): every field falls back on its own, so a draft always renders.
export type StoredDraftContent = {
  title: string;
  description: string;
  slug: string;
  tags: string[];
  faq: FaqItem[];
  quizCta: QuizCta | null;
  body: string;
  intent: DraftIntent | null;
  wordCount: number | null;
};

const looseString = z.string().catch("");
const looseStrings = z
  .array(z.unknown())
  .catch([])
  .transform((items) => items.flatMap((item) => (typeof item === "string" && item.trim() ? [item.trim()] : [])));
const looseFaq = z
  .array(z.unknown())
  .catch([])
  .transform((items) =>
    items.flatMap((item) => {
      const parsed = z.object({ question: z.string(), answer: z.string() }).safeParse(item);
      return parsed.success && parsed.data.question.trim() && parsed.data.answer.trim() ? [parsed.data] : [];
    }),
  );

const storedDraftContentSchema = z.object({
  title: looseString,
  description: looseString,
  slug: looseString,
  tags: looseStrings,
  faq: looseFaq,
  quizCta: z.enum(QUIZ_CTAS).nullable().catch(null).default(null),
  body: looseString,
  intent: z.enum(DRAFT_INTENTS).nullable().catch(null).default(null),
  wordCount: z.number().int().min(0).nullable().catch(null).default(null),
});

export const readDraftContent = (value: unknown): StoredDraftContent => {
  const source = value !== null && typeof value === "object" && !Array.isArray(value) ? value : {};
  return storedDraftContentSchema.parse(source);
};

// Words in a Markdown body (links count as their text; code fences and markup are ignored roughly).
export const countWords = (markdown: string): number => {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`~|]+/g, " ");
  const words = plain.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu);
  return words ? words.length : 0;
};
