import type { BrandFormInput, FieldIssue } from "@/features/brands/schemas";
import type { BrandSummary } from "@/lib/db/brands";

// State shared by the brand form (client) and its server actions. Pure: no server-only imports.

export const BRAND_FIELDS = ["name", "nichePrompt", "voicePrompt", "languages"] as const;
export type BrandField = (typeof BRAND_FIELDS)[number];

// What the owner typed, echoed back so the fields keep their values after a failed submit.
export type BrandFormValues = {
  name: string;
  nichePrompt: string;
  voicePrompt: string;
  languages: string[];
};

export type BrandFieldErrors = Partial<Record<BrandField, string>>;

export type BrandFormState =
  | { status: "idle"; values: BrandFormValues }
  | { status: "saved"; values: BrandFormValues }
  | { status: "error"; message: string; fieldErrors: BrandFieldErrors; values: BrandFormValues };

export const FIELDS_NEED_FIXING = "Some fields need fixing. Check the messages below each one.";

export const EMPTY_BRAND_VALUES: BrandFormValues = { name: "", nichePrompt: "", voicePrompt: "", languages: ["en"] };

const text = (value: FormDataEntryValue | null): string => (typeof value === "string" ? value : "");

export const readBrandFormData = (formData: FormData): BrandFormValues => ({
  name: text(formData.get("name")),
  nichePrompt: text(formData.get("nichePrompt")),
  voicePrompt: text(formData.get("voicePrompt")),
  languages: formData.getAll("languages").filter((value): value is string => typeof value === "string"),
});

export const toBrandFormInput = (values: BrandFormValues): BrandFormInput => ({ ...values });

export const brandToFormValues = (brand: Pick<BrandSummary, "name" | "nichePrompt" | "voicePrompt" | "languages">): BrandFormValues => ({
  name: brand.name,
  nichePrompt: brand.nichePrompt,
  voicePrompt: brand.voicePrompt ?? "",
  languages: [...brand.languages],
});

const isBrandField = (value: string): value is BrandField => BRAND_FIELDS.some((field) => field === value);

// First message per field; issue paths like "languages.0" map to their field.
export const toBrandFieldErrors = (issues: readonly FieldIssue[]): BrandFieldErrors => {
  const errors: BrandFieldErrors = {};
  for (const issue of issues) {
    const field = issue.path.split(".")[0] ?? "";
    if (isBrandField(field) && errors[field] === undefined) errors[field] = issue.message;
  }
  return errors;
};
