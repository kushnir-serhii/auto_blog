import { CircleAlertIcon } from "lucide-react";

type BrandFieldErrorProps = {
  id: string;
  message: string | undefined;
};

// Inline message under a field; the field points at it with aria-describedby.
export const BrandFieldError = ({ id, message }: BrandFieldErrorProps) =>
  message ? (
    <p id={id} className="flex items-start gap-2 text-sm text-destructive">
      <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 wrap-anywhere">{message}</span>
    </p>
  ) : null;
