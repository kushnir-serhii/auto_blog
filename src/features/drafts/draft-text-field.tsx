import type { ChangeEvent } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BrandFieldError } from "@/features/brands/brand-field-error";
import { focusCounter } from "@/features/topics/format";
import { cn } from "@/lib/utils";

type DraftTextFieldProps = {
  id: string;
  label: string;
  hint?: string;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
  // Shows "12 / 160" next to the label.
  max?: number;
  multiline?: boolean;
  rows?: number;
  mono?: boolean;
  className?: string;
};

// Controlled label + control + hint + inline error for the draft Edit form.
export const DraftTextField = ({
  id,
  label,
  hint,
  value,
  error,
  onChange,
  max,
  multiline = false,
  rows = 3,
  mono = false,
  className,
}: DraftTextFieldProps) => {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  const controlProps = {
    id,
    value,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.target.value),
  };

  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <div className="flex items-end justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        {max ? (
          <span
            aria-hidden
            className={cn("text-xs tabular-nums", value.trim().length > max ? "text-destructive" : "text-muted-foreground")}
          >
            {focusCounter(value.trim().length, max)}
          </span>
        ) : null}
      </div>
      {hint ? (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {multiline ? (
        <Textarea {...controlProps} rows={rows} className={cn("wrap-anywhere", mono && "font-mono")} />
      ) : (
        <Input {...controlProps} autoComplete="off" className={cn(mono && "font-mono")} />
      )}
      <BrandFieldError id={errorId} message={error} />
    </div>
  );
};
