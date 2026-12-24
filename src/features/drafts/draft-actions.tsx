import { CheckIcon, Loader2Icon, PencilIcon, RefreshCwIcon, ShieldAlertIcon, Undo2Icon, XIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { DraftStatus } from "@/features/blog/draft-status";
import type { DraftMode } from "@/features/drafts/draft-workspace-state";
import { DraftPublishSlot } from "@/features/drafts/draft-publish-slot";
import { DRAFT_REMINDER } from "@/features/drafts/format";

export type DraftPendingAction = "approve" | "unapprove" | "reject" | null;

type DraftActionsProps = {
  status: DraftStatus;
  mode: DraftMode;
  // An approve / unapprove / reject in flight (its button shows a spinner).
  pending: DraftPendingAction;
  // Any action or a write in flight: every button is off.
  busy: boolean;
  editButtonId: string;
  onApprove: () => void;
  onUnapprove: () => void;
  onMode: (mode: DraftMode) => void;
  // Regenerate / reject panel, shown under the buttons.
  panel: ReactNode;
};

const BOX = "flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10";

// The owner's moves for this status. Waiting for review: Approve (with the review reminder), Edit,
// Regenerate, Reject. Approved: Unapprove + the Publish slot (slice 5). Other statuses: nothing.
export const DraftActions = ({
  status,
  mode,
  pending,
  busy,
  editButtonId,
  onApprove,
  onUnapprove,
  onMode,
  panel,
}: DraftActionsProps) => {
  if (status === "approved") {
    return (
      <section aria-label="Draft actions" className={BOX}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <DraftPublishSlot />
          <Button type="button" variant="outline" className="w-full sm:w-auto" disabled={busy} onClick={onUnapprove}>
            {pending === "unapprove" ? <Loader2Icon aria-hidden className="animate-spin" /> : <Undo2Icon aria-hidden />}
            {pending === "unapprove" ? "Unapproving…" : "Unapprove"}
          </Button>
        </div>
      </section>
    );
  }
  if (status !== "pending_review") return null;

  return (
    <section aria-label="Review this draft" className={BOX}>
      <p id="draft-reminder" className="flex items-start gap-2 text-sm font-medium">
        <ShieldAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-foreground" />
        <span>{DRAFT_REMINDER}</span>
      </p>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <Button
          type="button"
          className="col-span-2 sm:col-span-1"
          aria-describedby="draft-reminder"
          disabled={busy}
          onClick={onApprove}
        >
          {pending === "approve" ? <Loader2Icon aria-hidden className="animate-spin" /> : <CheckIcon aria-hidden />}
          {pending === "approve" ? "Approving…" : "Approve"}
        </Button>
        <Button id={editButtonId} type="button" variant="outline" disabled={busy} onClick={() => onMode("edit")}>
          <PencilIcon aria-hidden />
          Edit
        </Button>
        <Button
          type="button"
          variant="outline"
          aria-expanded={mode === "regenerate"}
          aria-controls={mode === "regenerate" ? "draft-regenerate-panel" : undefined}
          disabled={busy}
          onClick={() => onMode(mode === "regenerate" ? "view" : "regenerate")}
        >
          <RefreshCwIcon aria-hidden />
          Regenerate
        </Button>
        <Button
          type="button"
          variant="destructive"
          className="col-span-2 sm:col-span-1 sm:ml-auto"
          aria-expanded={mode === "reject"}
          aria-controls={mode === "reject" ? "draft-reject-panel" : undefined}
          disabled={busy}
          onClick={() => onMode(mode === "reject" ? "view" : "reject")}
        >
          {pending === "reject" ? <Loader2Icon aria-hidden className="animate-spin" /> : <XIcon aria-hidden />}
          {pending === "reject" ? "Rejecting…" : "Reject"}
        </Button>
      </div>
      {panel}
    </section>
  );
};
