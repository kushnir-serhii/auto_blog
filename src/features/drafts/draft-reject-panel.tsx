"use client";

import { useEffect, useRef } from "react";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

type DraftRejectPanelProps = {
  busy: boolean;
  onReject: () => void;
  onCancel: () => void;
};

// Reject can't be undone, so it asks once.
export const DraftRejectPanel = ({ busy, onReject, onCancel }: DraftRejectPanelProps) => {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);

  return (
    <div
      id="draft-reject-panel"
      role="group"
      aria-labelledby="draft-reject-title"
      className="flex flex-col gap-3 border-t border-border pt-3"
    >
      <div className="space-y-1 text-sm">
        <p id="draft-reject-title" className="font-semibold">
          Reject this draft?
        </p>
        <p className="text-muted-foreground">It can&apos;t be undone. The topic goes back to Saved, so you can draft it again.</p>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button ref={ref} type="button" variant="destructive" disabled={busy} onClick={onReject}>
          <XIcon aria-hidden />
          Reject draft
        </Button>
      </div>
    </div>
  );
};
