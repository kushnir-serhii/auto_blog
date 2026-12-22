import { BrandFieldError } from "@/features/brands/brand-field-error";
import { BRAND_LANGUAGES, languageLabel } from "@/features/brands/schemas";

type BrandLanguagesFieldProps = {
  defaultValues: readonly string[];
  error: string | undefined;
};

const HINT_ID = "brand-languages-hint";
const ERROR_ID = "brand-languages-error";

// EN / UK checkboxes; the whole row is the 44px target.
export const BrandLanguagesField = ({ defaultValues, error }: BrandLanguagesFieldProps) => (
  <fieldset className="flex flex-col gap-2" aria-describedby={error ? `${HINT_ID} ${ERROR_ID}` : HINT_ID}>
    <legend className="text-sm leading-none font-medium">Languages</legend>
    <p id={HINT_ID} className="mt-2 text-sm text-muted-foreground">
      Topics and drafts are written in these. Pick at least one.
    </p>
    <div className="flex flex-col gap-2 sm:flex-row">
      {BRAND_LANGUAGES.map((language) => (
        <label
          key={language}
          className="flex min-h-touch cursor-pointer items-center gap-3 rounded-lg border border-input px-3 text-sm transition-colors select-none hover:bg-muted has-checked:border-primary has-focus-visible:ring-3 has-focus-visible:ring-ring/40 has-aria-invalid:border-destructive sm:min-w-40 dark:hover:bg-muted/50"
        >
          <input
            type="checkbox"
            name="languages"
            value={language}
            defaultChecked={defaultValues.includes(language)}
            aria-invalid={error ? true : undefined}
            className="size-4 shrink-0 accent-primary outline-none"
          />
          {languageLabel(language)}
        </label>
      ))}
    </div>
    <BrandFieldError id={ERROR_ID} message={error} />
  </fieldset>
);
