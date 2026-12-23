"use client";

import { useActionState, useEffect, useRef } from "react";
import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandFormResult } from "@/features/brands/brand-form-result";
import { BrandTextField } from "@/features/brands/brand-text-field";
import type { BlogWriterFormState, BlogWriterFormValues } from "@/features/brands/blog-writer-form-state";

type BrandBlogWriterFormProps = {
  // saveBlogWriterConfigAction bound to the brand id on the server.
  action: (previous: BlogWriterFormState, formData: FormData) => Promise<BlogWriterFormState>;
  initialValues: BlogWriterFormValues;
  // Never saved: the fields show the Calmisu defaults.
  usingDefaults: boolean;
};

// Where approved articles are committed and whose name they carry. Same pattern as BrandForm:
// uncontrolled fields with defaults from the last state (they survive React's reset after a submit),
// noValidate so every message comes from the shared schema.
export const BrandBlogWriterForm = ({ action, initialValues, usingDefaults }: BrandBlogWriterFormProps) => {
  const [state, formAction, isPending] = useActionState(action, { status: "idle", values: initialValues });
  const formRef = useRef<HTMLFormElement>(null);
  const fieldErrors = state.status === "error" && !isPending ? state.fieldErrors : {};

  // After a failed save, move focus to the first field that needs fixing.
  useEffect(() => {
    if (state.status !== "error") return;
    formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [state]);

  return (
    <form
      ref={formRef}
      action={formAction}
      noValidate
      aria-busy={isPending}
      aria-labelledby="blog-writer-settings-heading"
      className="flex flex-col gap-6 rounded-lg border border-border p-4"
    >
      <div className="space-y-1">
        <h3 id="blog-writer-settings-heading" className="text-sm font-semibold">
          Blog writer settings
        </h3>
        <p className="text-sm text-muted-foreground">
          {usingDefaults
            ? "Calmisu defaults, not saved yet. Approved articles are committed here when you press Publish."
            : "Approved articles are committed here when you press Publish."}
        </p>
      </div>
      <BrandTextField
        name="repo"
        label="Repository"
        hint="GitHub owner/name of the site, e.g. kushnir-serhii/calmisu_landing."
        defaultValue={state.values.repo}
        error={fieldErrors.repo}
      />
      <BrandTextField
        name="branch"
        label="Branch"
        hint="The site builds from this branch, usually main."
        defaultValue={state.values.branch}
        error={fieldErrors.branch}
      />
      <BrandTextField
        name="contentDir"
        label="Posts folder"
        hint="Folder in the repository where each article goes as <slug>.md, e.g. src/content/blog."
        defaultValue={state.values.contentDir}
        error={fieldErrors.contentDir}
      />
      <BrandTextField
        name="authorName"
        label="Author name"
        hint="Shown on every post. Empty = the site's default author."
        defaultValue={state.values.authorName}
        error={fieldErrors.authorName}
        optional
      />
      <BrandTextField
        name="authorBio"
        label="Author bio"
        hint="One line under the author name. Empty = the site's default bio."
        defaultValue={state.values.authorBio}
        error={fieldErrors.authorBio}
        optional
      />
      <BrandFormResult state={state} pending={isPending} savedMessage="Blog writer settings saved." />
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending ? <Loader2Icon aria-hidden className="animate-spin" /> : null}
          {isPending ? "Saving…" : "Save settings"}
        </Button>
      </div>
    </form>
  );
};
