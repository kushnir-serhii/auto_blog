import { z } from "zod";
import {
  countWords,
  DRAFT_FAQ_MAX,
  DRAFT_INTENTS,
  DRAFT_SLUG_MAX,
  DRAFT_TAGS_MAX,
  draftContentSchema,
  fencedLineMask,
  QUIZ_CTAS,
} from "@/features/blog/draft-schema";
import type { DraftContent } from "@/features/blog/draft-schema";

// The writer's raw reply → draft `content` (007). The LLM schema checks only the shape (structured
// outputs can't express lengths or patterns); cleanup then fixes what is safe to fix without asking
// again (slug, an H1 or FAQ section in the body, extra tags / FAQ items, the word count), and the strict
// draftContentSchema decides. Pure.

export const blogArticleOutputSchema = z.object({
  intent: z.enum(DRAFT_INTENTS),
  title: z.string(),
  description: z.string(),
  slug: z.string(),
  tags: z.array(z.string()),
  faq: z.array(z.object({ question: z.string(), answer: z.string() })),
  quizCta: z.enum(QUIZ_CTAS).nullable(),
  body: z.string(),
});
export type BlogArticleOutput = z.infer<typeof blogArticleOutputSchema>;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FALLBACK_SLUG = "article";

// Ukrainian (and Russian letters that show up in Ukrainian text) to Latin, the national 2010 table, simplified.
const CYRILLIC: Readonly<Record<string, string>> = {
  а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ie", ж: "zh", з: "z", и: "y", і: "i", ї: "i",
  й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh",
  ц: "ts", ч: "ch", ш: "sh", щ: "shch", ь: "", ю: "iu", я: "ia", ы: "y", э: "e", ё: "io", ъ: "",
};

// Cuts at the last hyphen within `max` (a word is never split unless it alone is longer).
const clipSlug = (slug: string, max: number): string => {
  if (slug.length <= max) return slug;
  const cut = slug.slice(0, max + 1);
  const hyphen = cut.lastIndexOf("-");
  return (hyphen > 0 ? cut.slice(0, hyphen) : slug.slice(0, max)).replace(/-+$/, "");
};

export const slugify = (value: string, max: number = DRAFT_SLUG_MAX): string => {
  const latin = [...value.toLowerCase()].map((char) => CYRILLIC[char] ?? char).join("");
  const ascii = latin
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clipSlug(ascii, max);
};

// The model's slug when it's valid, else one made from it or from the title.
export const toArticleSlug = (slug: string, title: string): string => {
  const given = slug.trim();
  if (SLUG_PATTERN.test(given) && given.length <= DRAFT_SLUG_MAX) return given;
  return slugify(given) || slugify(title) || FALLBACK_SLUG;
};

const HEADING = /^\s{0,3}(#{1,6})(?:\s+(.*?))?(?:\s+#+)?\s*$/;
const FAQ_TITLE = /^(?:FAQs?|Frequently asked questions|Часті запитання|Поширені запитання)$/i;

// Body cleanup: drops a leading H1 (the title is the page's H1) and turns any other H1 into an H2;
// removes a FAQ section (its heading and everything up to the next heading of the same or a higher
// level), since questions live in `faq`. Lines inside code fences are left alone.
export const cleanArticleBody = (body: string): string => {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const fenced = fencedLineMask(lines);
  const kept: string[] = [];
  let skipUntilLevel: number | null = null;
  let seenContent = false;

  for (const [index, line] of lines.entries()) {
    const heading = fenced[index] ? null : HEADING.exec(line);
    if (heading) {
      const level = heading[1]?.length ?? 0;
      const text = (heading[2] ?? "").replace(/[:.?!]+$/, "").trim();
      if (skipUntilLevel !== null && level <= skipUntilLevel) skipUntilLevel = null;
      if (skipUntilLevel === null && FAQ_TITLE.test(text)) {
        skipUntilLevel = level;
        continue;
      }
      if (skipUntilLevel === null && level === 1) {
        if (!seenContent || text === "") continue;
        kept.push(`## ${heading[2] ?? ""}`);
        seenContent = true;
        continue;
      }
    }
    if (skipUntilLevel !== null) continue;
    if (line.trim() !== "") seenContent = true;
    kept.push(line);
  }
  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
};

const cleanTags = (tags: readonly string[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags) {
    const text = tag.replace(/\s+/g, " ").trim();
    const key = text.toLowerCase();
    if (!text || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out.slice(0, DRAFT_TAGS_MAX);
};

// Cleaned reply, ready for draftContentSchema (the word count is ours, from the cleaned body).
export const normalizeBlogArticle = (output: BlogArticleOutput): Record<string, unknown> => {
  const title = output.title.replace(/\s+/g, " ").trim();
  const body = cleanArticleBody(output.body);
  return {
    title,
    description: output.description.replace(/\s+/g, " ").trim(),
    slug: toArticleSlug(output.slug, title),
    tags: cleanTags(output.tags),
    faq: output.faq
      .map((item) => ({ question: item.question.trim(), answer: item.answer.trim() }))
      .filter((item) => item.question !== "" && item.answer !== "")
      .slice(0, DRAFT_FAQ_MAX),
    ...(output.quizCta ? { quizCta: output.quizCta } : {}),
    body,
    intent: output.intent,
    wordCount: countWords(body),
  };
};

export type ArticleCheck =
  | { ok: true; content: DraftContent }
  | { ok: false; problems: string[]; candidate: Record<string, unknown> };

// "field: message" lines for the repair prompt and logs (no article text in them).
export const describeIssues = (issues: readonly z.core.$ZodIssue[]): string[] =>
  issues.map((issue) => {
    const path = issue.path.map(String).join(".");
    return path ? `${path}: ${issue.message}` : issue.message;
  });

export const checkBlogArticle = (output: BlogArticleOutput): ArticleCheck => {
  const candidate = normalizeBlogArticle(output);
  const parsed = draftContentSchema.safeParse(candidate);
  if (parsed.success) return { ok: true, content: parsed.data };
  return { ok: false, problems: describeIssues(parsed.error.issues), candidate };
};
