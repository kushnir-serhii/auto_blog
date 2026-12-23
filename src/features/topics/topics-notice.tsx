import Link from "next/link";
import { CircleAlertIcon, CircleCheckIcon, FileTextIcon, Undo2Icon, XIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { InboxNotice } from "@/features/topics/inbox-state";
import { cn } from "@/lib/utils";

type TopicsNoticeProps = {
  notice: InboxNotice | null;
  onUndo: () => void;
  onDismiss: () => void;
  // Hover or focus inside pauses the Undo timer.
  onPause: (paused: boolean) => void;
};

const BOX =
  "flex min-w-0 items-center justify-between gap-3 rounded-xl bg-card py-1 pr-1 pl-4 text-sm text-card-foreground shadow-lg ring-1";

// Result line ("Saved. Undo", "Draft ready for “…”. Open draft"), sticky above the bottom nav on a phone. Both live regions stay mounted
// so screen readers announce each new result.
export const TopicsNotice = ({ notice, onUndo, onDismiss, onPause }: TopicsNoticeProps) => (
  <div
    className="sticky bottom-[calc(var(--spacing-bottom-nav)+env(safe-area-inset-bottom)+var(--spacing)*3)] z-10 flex flex-col gap-2 md:bottom-6"
    onMouseEnter={() => onPause(true)}
    onMouseLeave={() => onPause(false)}
    onFocus={() => onPause(true)}
    onBlur={() => onPause(false)}
  >
    <div role="status" aria-live="polite" className="empty:hidden">
      {notice && notice.kind !== "error" ? (
        <div key={notice.id} className={cn(BOX, "ring-foreground/10")}>
          <p className="flex min-w-0 items-center gap-2 py-2">
            <CircleCheckIcon aria-hidden className="size-4 shrink-0 text-accent-foreground" />
            <span className="min-w-0 wrap-anywhere">{notice.message}</span>
          </p>
          {notice.kind === "moved" ? (
            <Button type="button" variant="ghost" size="sm" className="font-semibold text-primary" onClick={onUndo}>
              <Undo2Icon aria-hidden />
              Undo
            </Button>
          ) : notice.kind === "draft" ? (
            <div className="flex shrink-0 items-center">
              <Link
                href={notice.href}
                className={buttonVariants({ variant: "ghost", size: "sm", className: "font-semibold text-primary" })}
              >
                <FileTextIcon aria-hidden />
                Open draft
              </Link>
              <Button type="button" variant="ghost" size="icon" aria-label="Dismiss" onClick={onDismiss}>
                <XIcon aria-hidden />
              </Button>
            </div>
          ) : (
            <Button type="button" variant="ghost" size="icon" aria-label="Dismiss" onClick={onDismiss}>
              <XIcon aria-hidden />
            </Button>
          )}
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
