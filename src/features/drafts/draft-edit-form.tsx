"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { FormEvent } from "react";
import { CircleAlertIcon, Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  countWords,
  DRAFT_DESCRIPTION_MAX,
  DRAFT_SLUG_MAX,
  DRAFT_TAGS_MAX,
  DRAFT_TITLE_MAX,
  QUIZ_CTAS,
} from "@/features/blog/draft-schema";
import { BrandFieldError } from "@/features/brands/brand-field-error";
import { saveDraftContentAction } from "@/features/drafts/actions";
import type { DraftFieldErrors, DraftFormValues, DraftSaveState } from "@/features/drafts/draft-form-state";
import { DraftFaqFields } from "@/features/drafts/draft-faq-fields";
import type { DraftFaqRow } from "@/features/drafts/draft-faq-fields";
import { DraftTextField } from "@/features/drafts/draft-text-field";
import { formatWordCount, QUIZ_CTA_LABELS } from "@/features/drafts/format";

type DraftEditFormProps = {
  draftId: string;
  initialValues: DraftFormValues;
  onSaved: () => void;
  onCancel: () => void;
};

const FAILED = "Couldn't save the draft. Check the connection and try again.";

const toRows = (faq: DraftFormValues["faq"]): DraftFaqRow[] => faq.map((item, index) => ({ ...item, key: index }));

// Edit a draft waiting for review. Controlled fields (nothing resets after a save); the server
// validates with draftContentSchema and recomputes the word count. Save / Cancel stick to the bottom
// of the screen, so a long body never hides them.
export const DraftEditForm = ({ draftId, initialValues, onSaved, onCancel }: DraftEditFormProps) => {
  const [values, setValues] = useState<Omit<DraftFormValues, "faq">>(initialValues);
  const [faq, setFaq] = useState<DraftFaqRow[]>(() => toRows(initialValues.faq));
  const nextKey = useRef(initialValues.faq.length);
  const [result, setResult] = useState<DraftSaveState | null>(null);
  const [isPending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const errors: DraftFieldErrors = result?.status === "error" ? result.fieldErrors : {};

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>("input, textarea")?.focus();
  }, []);

  // After a failed save, move focus to the first field that needs fixing.
  useEffect(() => {
    if (result?.status !== "error") return;
    formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [result]);

  const set = (field: keyof Omit<DraftFormValues, "faq">) => (value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const payload: DraftFormValues = { ...values, faq: faq.map(({ question, answer }) => ({ question, answer })) };
    startTransition(async () => {
      let next: DraftSaveState;
      try {
        next = await saveDraftContentAction(draftId, payload);
      } catch {
        next = { status: "error", message: FAILED, fieldErrors: {} };
      }
      setResult(next);
      if (next.status === "saved") onSaved();
    });
  };

  const words = formatWordCount(countWords(values.body));

  return (
    <form
      ref={formRef}
      noValidate
      aria-busy={isPending}
      aria-labelledby="draft-edit-heading"
      onSubmit={submit}
      className="flex min-w-0 flex-col gap-6 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
    >
      <div className="space-y-1">
        <h2 id="draft-edit-heading" className="font-heading text-base font-semibold">
          Edit draft
        </h2>
        <p className="text-sm text-muted-foreground">Changes are saved to this draft. Nothing is published.</p>
      </div>
      <DraftTextField
        id="draft-title"
        label="Title"
        value={values.title}
        max={DRAFT_TITLE_MAX}
        error={errors.title}
        onChange={set("title")}
      />
      <DraftTextField
        id="draft-description"
        label="Description"
        hint="Shown in search results and link previews."
        value={values.description}
        max={DRAFT_DESCRIPTION_MAX}
        multiline
        rows={2}
        error={errors.description}
        onChange={set("description")}
      />
      <div className="grid gap-6 md:grid-cols-2">
        <DraftTextField
          id="draft-slug"
          label="Slug"
          hint="The post's address: lowercase letters, numbers and hyphens."
          value={values.slug}
          max={DRAFT_SLUG_MAX}
          mono
          error={errors.slug}
          onChange={set("slug")}
        />
        <DraftTextField
          id="draft-tags"
          label="Tags"
          hint={`1 to ${DRAFT_TAGS_MAX}, separated by commas.`}
          value={values.tags}
          error={errors.tags}
          onChange={set("tags")}
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="draft-quiz">Quiz teaser</Label>
        <p id="draft-quiz-hint" className="text-sm text-muted-foreground">
          The quiz the post points readers to at the end.
        </p>
        <NativeSelect
          id="draft-quiz"
          className="w-full md:w-72"
          value={values.quizCta}
          aria-invalid={errors.quizCta ? true : undefined}
          aria-describedby={errors.quizCta ? "draft-quiz-hint draft-quiz-error" : "draft-quiz-hint"}
          onChange={(event) => set("quizCta")(event.target.value)}
        >
          <NativeSelectOption value="">None</NativeSelectOption>
          {QUIZ_CTAS.map((cta) => (
            <NativeSelectOption key={cta} value={cta}>
              {QUIZ_CTA_LABELS[cta]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <BrandFieldError id="draft-quiz-error" message={errors.quizCta} />
      </div>
      <DraftFaqFields
        rows={faq}
        errors={errors}
        onChange={setFaq}
        onAdd={() => {
          setFaq((rows) => [...rows, { question: "", answer: "", key: nextKey.current }]);
          nextKey.current += 1;
        }}
      />
      <div className="flex min-w-0 flex-col gap-2">
        <DraftTextField
          id="draft-body"
          label="Article"
          hint="Markdown. Use ## for sections; no # title and no FAQ section (those come from the fields above)."
          value={values.body}
          multiline
          rows={18}
          mono
          className="[&_textarea]:min-h-96 [&_textarea]:text-sm [&_textarea]:leading-6"
          error={errors.body}
          onChange={set("body")}
        />
        {words ? <p className="text-sm text-muted-foreground tabular-nums">{words}</p> : null}
      </div>
      <div className="sticky bottom-[calc(var(--spacing-bottom-nav)+env(safe-area-inset-bottom)+var(--spacing)*3)] z-10 -mx-2 flex flex-col gap-2 rounded-xl bg-card p-2 shadow-lg ring-1 ring-foreground/10 md:bottom-6">
        <div role="alert" className="empty:hidden">
          {result?.status === "error" && !isPending ? (
            <p className="flex items-start gap-2 px-2 py-1 text-sm">
              <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
              <span className="min-w-0 wrap-anywhere">{result.message}</span>
            </p>
          ) : null}
        </div>
        <div className="flex gap-2 sm:justify-end">
          <Button type="button" variant="ghost" disabled={isPending} onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" className="flex-1 sm:flex-none" disabled={isPending}>
            {isPending ? <Loader2Icon aria-hidden className="animate-spin" /> : null}
            {isPending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </div>
    </form>
  );
};
