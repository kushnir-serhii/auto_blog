import { BrandFieldError } from "@/features/brands/brand-field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type BrandTextFieldProps = {
  name: string;
  label: string;
  hint: string;
  defaultValue: string;
  error: string | undefined;
  multiline?: boolean;
  optional?: boolean;
  placeholder?: string;
};

// Label, control, hint and inline error. The control lists the hint and error in aria-describedby.
export const BrandTextField = ({
  name,
  label,
  hint,
  defaultValue,
  error,
  multiline = false,
  optional = false,
  placeholder,
}: BrandTextFieldProps) => {
  const id = `brand-${name}`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const controlProps = {
    id,
    name,
    defaultValue,
    placeholder,
    required: !optional,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${hintId} ${errorId}` : hintId,
  };

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>
        {label}
        {optional ? <span className="font-normal text-muted-foreground">(optional)</span> : null}
      </Label>
      <p id={hintId} className="text-sm text-muted-foreground">
        {hint}
      </p>
      {multiline ? (
        <Textarea {...controlProps} rows={5} className="max-h-96 min-h-32 wrap-anywhere" />
      ) : (
        <Input {...controlProps} autoComplete="off" />
      )}
      <BrandFieldError id={errorId} message={error} />
    </div>
  );
};
