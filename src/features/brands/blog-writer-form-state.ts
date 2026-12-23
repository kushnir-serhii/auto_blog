import type { BlogWriterConfig, BlogWriterConfigInput } from "@/features/blog/config";
import type { FieldIssue } from "@/features/brands/schemas";

// State shared by the Blog writer settings form (client) and saveBlogWriterConfigAction (007).
// Pure: no server-only imports.

export const BLOG_WRITER_FIELDS = ["repo", "branch", "contentDir", "authorName", "authorBio"] as const;
export type BlogWriterField = (typeof BLOG_WRITER_FIELDS)[number];

export type BlogWriterFormValues = Record<BlogWriterField, string>;
export type BlogWriterFieldErrors = Partial<Record<BlogWriterField, string>>;

export type BlogWriterFormState =
  | { status: "idle"; values: BlogWriterFormValues }
  | { status: "saved"; values: BlogWriterFormValues }
  | { status: "error"; message: string; fieldErrors: BlogWriterFieldErrors; values: BlogWriterFormValues };

export const BLOG_WRITER_NEEDS_FIXING = "Some settings need fixing. Check the messages below each one.";

const text = (value: FormDataEntryValue | null): string => (typeof value === "string" ? value : "");

export const readBlogWriterFormData = (formData: FormData): BlogWriterFormValues => ({
  repo: text(formData.get("repo")),
  branch: text(formData.get("branch")),
  contentDir: text(formData.get("contentDir")),
  authorName: text(formData.get("authorName")),
  authorBio: text(formData.get("authorBio")),
});

export const toBlogWriterInput = (values: BlogWriterFormValues): BlogWriterConfigInput => ({ ...values });

export const blogWriterToFormValues = (config: BlogWriterConfig): BlogWriterFormValues => ({
  repo: config.repo,
  branch: config.branch,
  contentDir: config.contentDir,
  authorName: config.authorName ?? "",
  authorBio: config.authorBio ?? "",
});

const isField = (value: string): value is BlogWriterField => BLOG_WRITER_FIELDS.some((field) => field === value);

// First message per field.
export const toBlogWriterFieldErrors = (issues: readonly FieldIssue[]): BlogWriterFieldErrors => {
  const errors: BlogWriterFieldErrors = {};
  for (const issue of issues) {
    const field = issue.path.split(".")[0] ?? "";
    if (isField(field) && errors[field] === undefined) errors[field] = issue.message;
  }
  return errors;
};
