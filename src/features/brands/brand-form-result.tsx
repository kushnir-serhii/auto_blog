import { CircleAlertIcon, CircleCheckIcon } from "lucide-react";

type BrandFormResultProps = {
  // Any form state with idle / saved / error (brand details, schedule).
  state: { status: "idle" } | { status: "saved" } | { status: "error"; message: string };
  // A stale result hides while the next submit is in flight.
  pending: boolean;
  savedMessage?: string;
};

// Form-level result. Both live regions stay mounted so screen readers announce changes.
export const BrandFormResult = ({ state, pending, savedMessage = "Changes saved." }: BrandFormResultProps) => (
  <>
    <div role="alert" className="empty:hidden">
      {state.status === "error" && !pending ? (
        <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm dark:bg-destructive/10">
          <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
          <span className="min-w-0 wrap-anywhere">{state.message}</span>
        </p>
      ) : null}
    </div>
    <div role="status" aria-live="polite" className="empty:hidden">
      {state.status === "saved" && !pending ? (
        <p className="flex items-center gap-2 text-sm text-accent-foreground">
          <CircleCheckIcon aria-hidden className="size-4 shrink-0" />
          <span>{savedMessage}</span>
        </p>
      ) : null}
    </div>
  </>
);
