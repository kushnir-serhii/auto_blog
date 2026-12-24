import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DRAFT_FAQ_ANSWER_MAX, DRAFT_FAQ_MAX, DRAFT_FAQ_QUESTION_MAX } from "@/features/blog/draft-schema";
import { BrandFieldError } from "@/features/brands/brand-field-error";
import { canAddFaq, faqFieldKey } from "@/features/drafts/draft-form-state";
import type { DraftFaqValue, DraftFieldErrors } from "@/features/drafts/draft-form-state";
import { DraftTextField } from "@/features/drafts/draft-text-field";

export type DraftFaqRow = DraftFaqValue & { key: number };

type DraftFaqFieldsProps = {
  rows: readonly DraftFaqRow[];
  errors: DraftFieldErrors;
  onChange: (rows: DraftFaqRow[]) => void;
  onAdd: () => void;
};

// FAQ list editor: up to five question / answer pairs, each removable.
export const DraftFaqFields = ({ rows, errors, onChange, onAdd }: DraftFaqFieldsProps) => {
  const update = (index: number, field: keyof DraftFaqValue, value: string) =>
    onChange(rows.map((row, at) => (at === index ? { ...row, [field]: value } : row)));
  const remove = (index: number) => onChange(rows.filter((_, at) => at !== index));

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="text-sm font-medium">
        FAQ <span className="font-normal text-muted-foreground tabular-nums">({rows.length} of {DRAFT_FAQ_MAX})</span>
      </legend>
      <p className="-mt-1 text-sm text-muted-foreground">Shown under the article and used for search results. Up to {DRAFT_FAQ_MAX}.</p>
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">No questions yet.</p> : null}
      <ol className="flex flex-col gap-3">
        {rows.map((row, index) => (
          <li key={row.key} className="flex min-w-0 flex-col gap-3 rounded-lg border border-border p-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold">Question {index + 1}</p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-destructive"
                aria-label={`Remove question ${index + 1}`}
                onClick={() => remove(index)}
              >
                <Trash2Icon aria-hidden />
                Remove
              </Button>
            </div>
            <DraftTextField
              id={`draft-faq-${row.key}-question`}
              label="Question"
              value={row.question}
              max={DRAFT_FAQ_QUESTION_MAX}
              error={errors[faqFieldKey(index, "question")]}
              onChange={(value) => update(index, "question", value)}
            />
            <DraftTextField
              id={`draft-faq-${row.key}-answer`}
              label="Answer"
              value={row.answer}
              max={DRAFT_FAQ_ANSWER_MAX}
              multiline
              rows={3}
              error={errors[faqFieldKey(index, "answer")]}
              onChange={(value) => update(index, "answer", value)}
            />
          </li>
        ))}
      </ol>
      <BrandFieldError id="draft-faq-error" message={errors.faq} />
      <Button type="button" variant="outline" className="self-start" disabled={!canAddFaq(rows)} onClick={onAdd}>
        <PlusIcon aria-hidden />
        Add question
      </Button>
    </fieldset>
  );
};
