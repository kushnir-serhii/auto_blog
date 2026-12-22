"use client";

import { useActionState, useEffect, useRef } from "react";
import Link from "next/link";
import { Loader2Icon } from "lucide-react";
import { BrandFormResult } from "@/features/brands/brand-form-result";
import { BrandLanguagesField } from "@/features/brands/brand-languages-field";
import { BrandTextField } from "@/features/brands/brand-text-field";
import type { BrandFormState, BrandFormValues } from "@/features/brands/brand-form-state";
import { BRANDS_PATH } from "@/features/brands/format";
import { Button } from "@/components/ui/button";

type BrandFormProps = {
  mode: "create" | "edit";
  // createBrandAction, or updateBrandAction bound to the brand id on the server.
  action: (previous: BrandFormState, formData: FormData) => Promise<BrandFormState>;
  initialValues: BrandFormValues;
  // Supabase not configured: shown, but nothing can be saved.
  disabled?: boolean;
};

const SUBMIT_LABELS = {
  create: { idle: "Create brand", pending: "Creating…" },
  edit: { idle: "Save changes", pending: "Saving…" },
} as const;

// Uses noValidate so every message comes from the shared schema and shows inline (not browser bubbles).
// Fields are uncontrolled; their defaults come from the last state, so typed values survive the
// form reset React does after each submit.
export const BrandForm = ({ mode, action, initialValues, disabled = false }: BrandFormProps) => {
  const [state, formAction, isPending] = useActionState(action, { status: "idle", values: initialValues });
  const formRef = useRef<HTMLFormElement>(null);
  const fieldErrors = state.status === "error" && !isPending ? state.fieldErrors : {};
  const labels = SUBMIT_LABELS[mode];

  // After a failed submit, move focus to the first field that needs fixing.
  useEffect(() => {
    if (state.status !== "error") return;
    formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} noValidate aria-busy={isPending} className="flex flex-col gap-6">
      <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-6">
        <BrandTextField
          name="name"
          label="Name"
          hint="Shown on the dashboard. Up to 80 characters."
          placeholder="e.g. Calmisu blog"
          defaultValue={state.values.name}
          error={fieldErrors.name}
        />
        <BrandTextField
          name="nichePrompt"
          label="Niche prompt"
          hint="Tells the scout what to look for and what to skip: audience, topics, angles. Used when it scores new topics."
          defaultValue={state.values.nichePrompt}
          error={fieldErrors.nichePrompt}
          multiline
        />
        <BrandTextField
          name="voicePrompt"
          label="Voice prompt"
          hint="How drafts should sound: tone, words to use or avoid. Used by the writers."
          defaultValue={state.values.voicePrompt}
          error={fieldErrors.voicePrompt}
          multiline
          optional
        />
        <BrandLanguagesField defaultValues={state.values.languages} error={fieldErrors.languages} />
      </fieldset>
      <BrandFormResult state={state} pending={isPending} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {mode === "create" ? (
          <Button asChild variant="outline">
            <Link href={BRANDS_PATH}>Cancel</Link>
          </Button>
        ) : null}
        <Button type="submit" disabled={disabled || isPending}>
          {isPending ? <Loader2Icon aria-hidden className="animate-spin" /> : null}
          {isPending ? labels.pending : labels.idle}
        </Button>
      </div>
    </form>
  );
};
