import { CheckCircle2Icon, CircleAlertIcon, Loader2Icon, RotateCwIcon, SendIcon, XCircleIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { BLOG_MESSAGES, formatRegenerateFailed } from "@/features/blog/blog-draft-state";
import type { DraftStatus } from "@/features/blog/draft-status";
import { DRAFT_PAGE_MESSAGES } from "@/features/drafts/draft-workspace-state";

type DraftStatePanelProps = {
  status: DraftStatus;
  error: string | null;
  writing: boolean;
  timedOut: boolean;
  publishedLabel: string | null;
  // Disabled while another action runs.
  busy: boolean;
  onRetry: () => void;
  onCheckAgain: () => void;
};

const ALERT =
  "flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between dark:bg-destructive/10";
const INFO = "flex flex-col gap-3 rounded-xl bg-muted px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between";

const Line = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
  <p className="flex min-w-0 items-start gap-2">
    {icon}
    <span className="min-w-0 wrap-anywhere">{children}</span>
  </p>
);

// The draft's state above its content. Errors sit in an alert region and writing progress in a
// status region; both stay mounted so a change after an action or a poll is announced. The approved /
// rejected / published lines aren't live: the action's result line announces those moves.
export const DraftStatePanel = ({
  status,
  error,
  writing,
  timedOut,
  publishedLabel,
  busy,
  onRetry,
  onCheckAgain,
}: DraftStatePanelProps) => {
  const generating = writing || status === "generating";
  const failedMessage =
    !generating && status === "failed"
      ? (error ?? BLOG_MESSAGES.failed)
      : !generating && status === "pending_review" && error
        ? formatRegenerateFailed(error)
        : null;

  return (
    <>
      <div role="alert" className="empty:hidden">
        {failedMessage ? (
          <div className={ALERT}>
            <Line icon={<CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />}>
              {failedMessage}
            </Line>
            {status === "failed" ? (
              <Button type="button" variant="outline" className="self-start sm:self-auto" disabled={busy} onClick={onRetry}>
                <RotateCwIcon aria-hidden />
                Retry
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      <div role="status" aria-live="polite" className="empty:hidden">
        {generating && !timedOut ? (
          <div className={INFO}>
            <Line icon={<Loader2Icon aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin" />}>
              Writing the article. This can take a few minutes; you can leave this page.
            </Line>
          </div>
        ) : null}
        {generating && timedOut ? (
          <div className={INFO}>
            <Line icon={<Loader2Icon aria-hidden className="mt-0.5 size-4 shrink-0" />}>{DRAFT_PAGE_MESSAGES.stillWriting}</Line>
            <Button type="button" variant="outline" className="self-start sm:self-auto" onClick={onCheckAgain}>
              <RotateCwIcon aria-hidden />
              Check again
            </Button>
          </div>
        ) : null}
      </div>
      {!generating && status === "rejected" ? (
        <div className={INFO}>
          <Line icon={<XCircleIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}>
            This draft was rejected. Its topic is back in Saved, so you can start a new draft from it.
          </Line>
        </div>
      ) : null}
      {!generating && status === "published" ? (
        <div className={INFO}>
          <Line icon={<SendIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-foreground" />}>
            {publishedLabel ?? "Published."}
          </Line>
        </div>
      ) : null}
      {!generating && status === "approved" ? (
        <div className={INFO}>
          <Line icon={<CheckCircle2Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-foreground" />}>
            This draft is approved. Unapprove it to make changes.
          </Line>
        </div>
      ) : null}
    </>
  );
};
