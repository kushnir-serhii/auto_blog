"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CoinsIcon, RefreshCwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BrandFieldError } from "@/features/brands/brand-field-error";
import { coinsEstimateLabel } from "@/features/drafts/format";
import { focusCounter } from "@/features/topics/format";

type DraftRegeneratePanelProps = {
  estimateCoins: number;
  // BLOG_NOTE_MAX, passed from the server (the prompt module isn't needed in the browser).
  noteMax: number;
  busy: boolean;
  onRegenerate: (note: string | undefined) => void;
  onCancel: () => void;
};

// Regenerate with an optional note for the writer. The current article stays until the new one is
// ready (and stays if the rewrite fails).
export const DraftRegeneratePanel = ({ estimateCoins, noteMax, busy, onRegenerate, onCancel }: DraftRegeneratePanelProps) => {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => ref.current?.focus(), []);

  const submit = () => {
    const trimmed = note.trim();
    if (trimmed.length > noteMax) {
      setError(`Keep the note to ${noteMax} characters or fewer.`);
      ref.current?.focus();
      return;
    }
    setError(null);
    onRegenerate(trimmed === "" ? undefined : trimmed);
  };

  return (
    <div
      id="draft-regenerate-panel"
      role="group"
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-3 border-t border-border pt-3"
    >
      <p id={`${id}-title`} className="text-sm font-semibold">
        Regenerate the article
      </p>
      <div className="flex flex-col gap-2">
        <div className="flex items-end justify-between gap-3">
          <Label htmlFor={id}>
            Note for the writer <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <span className="text-xs text-muted-foreground tabular-nums" aria-hidden>
            {focusCounter(note.length, noteMax)}
          </span>
        </div>
        <p id={hintId} className="text-sm text-muted-foreground">
          What to change, e.g. &ldquo;Shorter, and add a section on sleep.&rdquo; Up to {noteMax} characters.
        </p>
        <Textarea
          ref={ref}
          id={id}
          value={note}
          rows={3}
          className="max-h-64 min-h-24 wrap-anywhere"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          onChange={(event) => setNote(event.target.value)}
        />
        <BrandFieldError id={errorId} message={error ?? undefined} />
      </div>
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <CoinsIcon aria-hidden className="size-4 shrink-0" />
        <span className="tabular-nums">{coinsEstimateLabel(estimateCoins)}. The current draft stays until the new one is ready.</span>
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" disabled={busy} onClick={submit}>
          <RefreshCwIcon aria-hidden />
          Regenerate
        </Button>
      </div>
    </div>
  );
};
