import { CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";

type BrandsErrorProps = {
  title?: string;
  message: string;
  // Retry control: BrandsRetryButton (refresh) or the route error boundary's retry.
  action: ReactNode;
};

export const BrandsError = ({ title = "Brands didn't load", message, action }: BrandsErrorProps) => (
  <section
    role="alert"
    className="flex flex-col items-start gap-4 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-4 sm:flex-row sm:items-center sm:justify-between dark:bg-destructive/10"
  >
    <div className="flex min-w-0 items-start gap-3 text-sm">
      <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
      <div className="min-w-0 space-y-1">
        <p className="font-medium">{title}</p>
        <p className="break-words text-muted-foreground">{message}</p>
      </div>
    </div>
    <div className="shrink-0">{action}</div>
  </section>
);
