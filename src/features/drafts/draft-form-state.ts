import { countWords, DRAFT_FAQ_MAX } from "@/features/blog/draft-schema";
import type { DraftIntent, StoredDraftContent } from "@/features/blog/draft-schema";
import type { FieldIssue } from "@/features/brands/schemas";

// The draft Edit form (007 slice 4): values, conversion to `content` and field errors. Shared by the
// form (client) and saveDraftContentAction. Pure.

export type DraftFaqValue = { question: string; answer: string };

export type DraftFormValues = {
  title: string;
  description: string;
  slug: string;
  // Comma-separated in the form.
  tags: string;
  // "" = no quiz teaser.
  quizCta: string;
  faq: DraftFaqValue[];
  body: string;
};

// Keys: "title", "tags", "faq", "faq.0.question", "faq.2.answer", "body"…
export type DraftFieldErrors = Partial<Record<string, string>>;

export type DraftSaveState =
  | { status: "saved"; wordCount: number }
  | { status: "error"; message: string; fieldErrors: DraftFieldErrors };

export const DRAFT_NEEDS_FIXING = "Some fields need fixing. Check the messages below each one.";

export const toDraftFormValues = (content: StoredDraftContent): DraftFormValues => ({
  title: content.title,
  description: content.description,
  slug: content.slug,
  tags: content.tags.join(", "),
  quizCta: content.quizCta ?? "",
  faq: content.faq.map(({ question, answer }) => ({ question, answer })),
  body: content.body,
});

export const splitTags = (value: string): string[] =>
  value
    .split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);

// The `content` to validate and save. Intent stays what the writer picked; the word count is always
// recomputed from the body. An unknown quiz value is passed on so the schema refuses it.
export const toDraftContentInput = (values: DraftFormValues, intent: DraftIntent | null): Record<string, unknown> => {
  const quizCta = values.quizCta.trim();
  return {
    title: values.title,
    description: values.description,
    slug: values.slug.trim(),
    tags: splitTags(values.tags),
    faq: values.faq.map(({ question, answer }) => ({ question, answer })),
    ...(quizCta === "" ? {} : { quizCta }),
    body: values.body,
    intent: intent ?? "explainer",
    wordCount: countWords(values.body),
  };
};

// First message per field. Tag issues ("tags.2") belong to the one Tags input; FAQ issues keep
// their row and field ("faq.1.answer").
export const toDraftFieldErrors = (issues: readonly FieldIssue[]): DraftFieldErrors => {
  const errors: DraftFieldErrors = {};
  for (const issue of issues) {
    const parts = issue.path.split(".");
    const key = parts[0] === "faq" && parts.length >= 3 ? parts.slice(0, 3).join(".") : (parts[0] ?? "");
    if (key && errors[key] === undefined) errors[key] = issue.message;
  }
  return errors;
};

export const canAddFaq = (faq: readonly DraftFaqValue[]): boolean => faq.length < DRAFT_FAQ_MAX;

export const faqFieldKey = (index: number, field: keyof DraftFaqValue): string => `faq.${index}.${field}`;
