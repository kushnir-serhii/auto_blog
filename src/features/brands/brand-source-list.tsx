"use client";

import { useEffect, useRef, useState } from "react";
import type { ClipboardEvent, KeyboardEvent } from "react";
import { ClipboardPasteIcon, PlusIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { BrandFieldError } from "@/features/brands/brand-field-error";
import { BrandSourcePaste } from "@/features/brands/brand-source-paste";
import { SOURCE_LIST_COPY, formatPasteResult, mergePastedLines, sourceNoun } from "@/features/brands/schedule-form-state";
import { SOURCES_PER_LIST_MAX } from "@/features/brands/schemas";
import type { SourceKind } from "@/features/brands/schemas";
import { cn } from "@/lib/utils";

export type SourceRow = { id: number; value: string };

type BrandSourceListProps = {
  kind: SourceKind;
  rows: SourceRow[];
  // Messages by row id (from issue paths like "sources.rss.2", mapped by the form).
  rowErrors: Readonly<Record<number, string>>;
  listError: string | undefined;
  onAdd: () => void;
  onRemove: (index: number) => void;
  // Replace the whole list (paste); rows whose value is unchanged keep their id.
  onReplace: (values: string[]) => void;
  onRowEdit: (id: number, value: string) => void;
};

// One source list: a row per source (named `kind`, so the form submits them in order), add / remove,
// and "paste many". Rows wrap long values instead of scrolling sideways.
export const BrandSourceList = ({ kind, rows, rowErrors, listError, onAdd, onRemove, onReplace, onRowEdit }: BrandSourceListProps) => {
  const copy = SOURCE_LIST_COPY[kind];
  const base = `schedule-${kind}`;
  const [pasting, setPasting] = useState(false);
  const [notice, setNotice] = useState("");
  // DOM id to focus after rows change (add / remove / paste); seq re-triggers the same id.
  const [focusTarget, setFocusTarget] = useState<{ id: string; seq: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const full = rows.length >= SOURCES_PER_LIST_MAX;
  const over = rows.length > SOURCES_PER_LIST_MAX;

  useEffect(() => {
    if (!focusTarget) return;
    listRef.current?.querySelector<HTMLElement>(`#${focusTarget.id}`)?.focus();
  }, [focusTarget]);

  const focus = (id: string) => setFocusTarget((previous) => ({ id, seq: (previous?.seq ?? 0) + 1 }));
  const rowId = (index: number) => `${base}-${index}`;

  const add = () => {
    onAdd();
    setNotice("");
    focus(rowId(rows.length));
  };

  const remove = (index: number) => {
    onRemove(index);
    setNotice(`Removed ${sourceNoun(kind, 1)} ${index + 1}.`);
    if (rows.length - 1 === 0) focus(`${base}-add`);
    else focus(rowId(Math.min(index, rows.length - 2)));
  };

  // Returns the new row count.
  const paste = (text: string): number => {
    const result = mergePastedLines(
      rows.map((row) => row.value),
      text,
    );
    onReplace(result.values);
    setNotice(formatPasteResult(result, kind));
    return result.values.length;
  };

  const closePaste = (count: number) => {
    setPasting(false);
    // A full list disables the buttons, so focus goes to the last row instead.
    focus(count >= SOURCES_PER_LIST_MAX ? rowId(count - 1) : `${base}-paste-toggle`);
  };

  // A multi-line paste into a row spreads over rows (same rules as "Paste many").
  const pasteIntoRow = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const text = event.clipboardData.getData("text");
    if (!/[\r\n]/.test(text)) return;
    event.preventDefault();
    paste(text);
  };

  // Rows are single-line values: Enter doesn't add a line break.
  const blockEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter") event.preventDefault();
  };

  return (
    <section aria-labelledby={`${base}-title`} aria-describedby={`${base}-hint`} className="flex min-w-0 flex-col gap-3">
      <div className="flex items-baseline justify-between gap-4">
        <h4 id={`${base}-title`} className="text-sm font-medium">
          {copy.title}
        </h4>
        <span className={cn("text-sm tabular-nums text-muted-foreground", over && "text-destructive")}>
          {rows.length} / {SOURCES_PER_LIST_MAX}
          <span className="sr-only"> {sourceNoun(kind, 2)} used</span>
        </span>
      </div>
      <p id={`${base}-hint`} className="-mt-2 text-sm text-muted-foreground">
        {copy.hint}
      </p>

      <div ref={listRef} className="flex flex-col gap-3">
        {rows.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-3 text-sm text-muted-foreground">
            {copy.empty}
          </p>
        ) : (
          <ol className="flex flex-col gap-2">
            {rows.map((row, index) => {
              const id = rowId(index);
              const error = rowErrors[row.id];
              return (
                <li key={row.id} className="flex flex-col gap-1">
                  <div className="flex items-start gap-2">
                    <Textarea
                      id={id}
                      name={kind}
                      rows={1}
                      value={row.value}
                      onChange={(event) => onRowEdit(row.id, event.target.value.replace(/[\r\n]+/g, " "))}
                      onPaste={pasteIntoRow}
                      onKeyDown={blockEnter}
                      placeholder={copy.placeholder}
                      autoComplete="off"
                      spellCheck={kind === "queries"}
                      aria-label={`${copy.one} ${index + 1}`}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${id}-error` : undefined}
                      className="min-h-touch resize-none py-2.5 wrap-anywhere"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => remove(index)}
                      aria-label={`Remove ${sourceNoun(kind, 1)} ${index + 1}`}
                    >
                      <XIcon aria-hidden />
                    </Button>
                  </div>
                  <BrandFieldError id={`${id}-error`} message={error} />
                </li>
              );
            })}
          </ol>
        )}

        <BrandFieldError id={`${base}-error`} message={listError} />

        {pasting ? (
          <BrandSourcePaste
            id={`${base}-paste`}
            label={copy.paste}
            placeholder={copy.placeholder}
            onAdd={(text) => closePaste(paste(text))}
            onCancel={() => closePaste(rows.length)}
          />
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button id={`${base}-add`} type="button" variant="outline" disabled={full} onClick={add}>
            <PlusIcon aria-hidden />
            {copy.add}
          </Button>
          <Button
            id={`${base}-paste-toggle`}
            type="button"
            variant="ghost"
            disabled={full && !pasting}
            aria-expanded={pasting}
            aria-controls={pasting ? `${base}-paste` : undefined}
            onClick={() => {
              setPasting((open) => !open);
              setNotice("");
            }}
          >
            <ClipboardPasteIcon aria-hidden />
            Paste many
          </Button>
        </div>
        {full ? (
          <p className="text-sm text-muted-foreground">
            The list is full ({SOURCES_PER_LIST_MAX} max). Remove one to add another.
          </p>
        ) : null}
        <div role="status" aria-live="polite" className="text-sm text-muted-foreground empty:hidden">
          {notice}
        </div>
      </div>
    </section>
  );
};
