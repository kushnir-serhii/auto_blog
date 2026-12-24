import { CircleAlertIcon, CircleCheckIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DraftNotice as DraftNoticeValue } from "@/features/drafts/draft-workspace-state";
import { cn } from "@/lib/utils";

type DraftNoticeProps = {
  notice: DraftNoticeValue | null;
  onDismiss: () => void;
};

const BOX =
  "flex min-w-0 items-center justify-between gap-3 rounded-xl bg-card py-1 pr-1 pl-4 text-sm text-card-foreground shadow-lg ring-1";

// Result line ("Saved.", "Approved…", errors), sticky above the bottom nav on a phone. Both live
// regions stay mounted so each new result is announced.
export const DraftNotice = ({ notice, onDismiss }: DraftNoticeProps) => (
  <div className="sticky bottom-[calc(var(--spacing-bottom-nav)+env(safe-area-inset-bottom)+var(--spacing)*3)] z-20 flex flex-col gap-2 empty:hidden md:bottom-6">
    <div role="status" aria-live="polite" className="empty:hidden">
      {notice?.kind === "ok" ? (
        <div key={notice.id} className={cn(BOX, "ring-foreground/10")}>
          <p className="flex min-w-0 items-center gap-2 py-2">
            <CircleCheckIcon aria-hidden className="size-4 shrink-0 text-accent-foreground" />
            <span className="min-w-0 wrap-anywhere">{notice.message}</span>
          </p>
          <Button type="button" variant="ghost" size="icon" aria-label="Dismiss" onClick={onDismiss}>
            <XIcon aria-hidden />
          </Button>
        </div>
      ) : null}
    </div>
    <div role="alert" className="empty:hidden">
      {notice?.kind === "error" ? (
        <div key={notice.id} className={cn(BOX, "ring-destructive/40")}>
          <p className="flex min-w-0 items-start gap-2 py-2">
            <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
            <span className="min-w-0 wrap-anywhere">{notice.message}</span>
          </p>
          <Button type="button" variant="ghost" size="icon" aria-label="Dismiss" onClick={onDismiss}>
            <XIcon aria-hidden />
          </Button>
        </div>
      ) : null}
    </div>
  </div>
);
