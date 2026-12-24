"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ReactNode } from "react";
import type { DraftStatus } from "@/features/blog/draft-status";
import { approveDraftAction, rejectDraftAction, unapproveDraftAction } from "@/features/drafts/actions";
import type { DraftStatusActionState } from "@/features/drafts/actions";
import { DraftActions } from "@/features/drafts/draft-actions";
import type { DraftPendingAction } from "@/features/drafts/draft-actions";
import { DraftEditForm } from "@/features/drafts/draft-edit-form";
import type { DraftFormValues } from "@/features/drafts/draft-form-state";
import { DraftNotice } from "@/features/drafts/draft-notice";
import { DraftRegeneratePanel } from "@/features/drafts/draft-regenerate-panel";
import { DraftRejectPanel } from "@/features/drafts/draft-reject-panel";
import { DraftStatePanel } from "@/features/drafts/draft-state-panel";
import { DRAFT_PAGE_MESSAGES } from "@/features/drafts/draft-workspace-state";
import type { DraftMode, DraftNotice as DraftNoticeValue, DraftNoticeDraft } from "@/features/drafts/draft-workspace-state";
import { useDraftWriting } from "@/features/drafts/use-draft-writing";
import { cn } from "@/lib/utils";

type DraftWorkspaceProps = {
  draftId: string;
  status: DraftStatus;
  error: string | null;
  // The content can be edited (pending_review) — the form's starting values.
  formValues: DraftFormValues;
  hasContent: boolean;
  publishedLabel: string | null;
  estimateCoins: number;
  noteMax: number;
  // Post details, preview and FAQ, rendered on the server.
  children: ReactNode;
};

const EDIT_BUTTON_ID = "draft-edit-button";

const callStatus = async (run: () => Promise<DraftStatusActionState>): Promise<DraftStatusActionState> => {
  try {
    return await run();
  } catch {
    return { status: "error", message: DRAFT_PAGE_MESSAGES.failed };
  }
};

// The interactive part of the draft page: state panel, actions, Edit / Regenerate / Reject and the
// result line. Server actions revalidate the page, so the props are always the saved draft.
export const DraftWorkspace = ({
  draftId,
  status,
  error,
  formValues,
  hasContent,
  publishedLabel,
  estimateCoins,
  noteMax,
  children,
}: DraftWorkspaceProps) => {
  const [mode, setMode] = useState<DraftMode>("view");
  const [notice, setNotice] = useState<DraftNoticeValue | null>(null);
  const [pending, setPending] = useState<DraftPendingAction>(null);
  const [, startTransition] = useTransition();
  const nextId = useRef(0);
  const focusEdit = useRef(false);

  const show = (draft: DraftNoticeDraft) => {
    nextId.current += 1;
    setNotice({ ...draft, id: nextId.current });
  };

  const writing = useDraftWriting({ draftId, generating: status === "generating", onNotice: show });
  const generating = writing.writing || status === "generating";
  const busy = pending !== null || generating;
  // Panels only make sense while the draft waits for review.
  const activeMode: DraftMode = status === "pending_review" && !generating ? mode : "view";

  // Back from the form: focus returns to Edit.
  useEffect(() => {
    if (activeMode !== "view" || !focusEdit.current) return;
    focusEdit.current = false;
    document.getElementById(EDIT_BUTTON_ID)?.focus();
  }, [activeMode]);

  const leaveEdit = () => {
    focusEdit.current = true;
    setMode("view");
  };

  const move = (action: Exclude<DraftPendingAction, null>, run: () => Promise<DraftStatusActionState>, done: string) => {
    setPending(action);
    startTransition(async () => {
      const result = await callStatus(run);
      setPending(null);
      setMode("view");
      show(result.status === "ok" ? { kind: "ok", message: done } : { kind: "error", message: result.message });
    });
  };

  const regenerate = (note?: string) => {
    setMode("view");
    writing.regenerate(note);
  };

  const panel =
    activeMode === "regenerate" ? (
      <DraftRegeneratePanel
        estimateCoins={estimateCoins}
        noteMax={noteMax}
        busy={busy}
        onRegenerate={regenerate}
        onCancel={() => setMode("view")}
      />
    ) : activeMode === "reject" ? (
      <DraftRejectPanel
        busy={busy}
        onReject={() => move("reject", () => rejectDraftAction(draftId), DRAFT_PAGE_MESSAGES.rejected)}
        onCancel={() => setMode("view")}
      />
    ) : null;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DraftStatePanel
        status={status}
        error={error}
        writing={writing.writing}
        timedOut={writing.timedOut}
        publishedLabel={publishedLabel}
        busy={busy}
        onRetry={() => regenerate()}
        onCheckAgain={writing.checkAgain}
      />
      {activeMode === "edit" ? (
        <DraftEditForm
          draftId={draftId}
          initialValues={formValues}
          onSaved={() => {
            show({ kind: "ok", message: DRAFT_PAGE_MESSAGES.saved });
            leaveEdit();
          }}
          onCancel={leaveEdit}
        />
      ) : (
        <>
          {generating ? null : (
            <DraftActions
              status={status}
              mode={activeMode}
              pending={pending}
              busy={busy}
              editButtonId={EDIT_BUTTON_ID}
              onApprove={() => move("approve", () => approveDraftAction(draftId), DRAFT_PAGE_MESSAGES.approved)}
              onUnapprove={() => move("unapprove", () => unapproveDraftAction(draftId), DRAFT_PAGE_MESSAGES.unapproved)}
              onMode={setMode}
              panel={panel}
            />
          )}
          {hasContent ? (
            <div
              aria-busy={generating || undefined}
              className={cn("flex min-w-0 flex-col gap-4 transition-opacity", generating && "opacity-60")}
            >
              {generating ? <p className="text-sm font-medium text-muted-foreground">Current version, until the new one is ready</p> : null}
              {children}
            </div>
          ) : null}
        </>
      )}
      <DraftNotice notice={notice} onDismiss={() => setNotice(null)} />
    </div>
  );
};
