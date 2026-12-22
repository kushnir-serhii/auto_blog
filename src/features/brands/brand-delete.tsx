"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { CircleAlertIcon, Loader2Icon, Trash2Icon } from "lucide-react";
import type { DeleteBrandState } from "@/features/brands/actions";
import { Button } from "@/components/ui/button";

type BrandDeleteProps = {
  brandName: string;
  // deleteBrandAction bound to the brand id on the server; redirects to /brands on success.
  action: (previous: DeleteBrandState) => Promise<DeleteBrandState>;
};

const WARNING_ID = "brand-delete-warning";

// Danger zone with an inline confirm step (no dialog: stays in place on a phone).
export const BrandDelete = ({ brandName, action }: BrandDeleteProps) => {
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, isPending] = useActionState(action, { status: "idle" });
  const confirmRef = useRef<HTMLButtonElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  // Focus follows the step: into the confirm panel when it opens, back to the trigger on cancel.
  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
    else if (wasConfirming.current) startRef.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  return (
    <section aria-labelledby="brand-delete-heading" className="flex flex-col gap-4 rounded-xl border border-destructive/30 p-4 md:p-6">
      <div className="space-y-1">
        <h2 id="brand-delete-heading" className="font-heading text-base font-semibold">
          Delete brand
        </h2>
        <p className="text-sm text-muted-foreground">
          Removes the brand with its topics, drafts, modules and schedule.
        </p>
      </div>
      {confirming ? (
        <form action={formAction} aria-busy={isPending} className="flex flex-col gap-4">
          <p
            id={WARNING_ID}
            className="flex items-start gap-2 rounded-lg bg-destructive/5 px-3 py-2 text-sm dark:bg-destructive/10"
          >
            <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
            <span className="min-w-0 wrap-anywhere">
              Delete <span className="font-medium">{brandName}</span>? Its topics, drafts, modules and schedule are
              deleted too. This can&apos;t be undone.
            </span>
          </p>
          <div role="alert" className="empty:hidden">
            {state.status === "error" && !isPending ? (
              <p className="text-sm text-destructive wrap-anywhere">{state.message}</p>
            ) : null}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" disabled={isPending} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              ref={confirmRef}
              type="submit"
              variant="destructive"
              disabled={isPending}
              aria-describedby={WARNING_ID}
            >
              {isPending ? <Loader2Icon aria-hidden className="animate-spin" /> : <Trash2Icon aria-hidden />}
              {isPending ? "Deleting…" : "Delete for good"}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex sm:justify-end">
          <Button ref={startRef} type="button" variant="destructive" className="w-full sm:w-auto" onClick={() => setConfirming(true)}>
            <Trash2Icon aria-hidden />
            Delete brand
          </Button>
        </div>
      )}
    </section>
  );
};
