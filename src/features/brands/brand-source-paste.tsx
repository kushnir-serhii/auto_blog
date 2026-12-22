"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type BrandSourcePasteProps = {
  id: string;
  // e.g. "Paste feed URLs, one per line"
  label: string;
  placeholder: string;
  onAdd: (text: string) => void;
  onCancel: () => void;
};

// "Paste many" panel: one source per line. Not a form field (no name), so it is never submitted.
export const BrandSourcePaste = ({ id, label, placeholder, onAdd, onCancel }: BrandSourcePasteProps) => {
  const [text, setText] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  return (
    <div id={id} className="flex flex-col gap-2 rounded-lg bg-muted/60 p-3 dark:bg-muted/30">
      <Label htmlFor={`${id}-text`}>{label}</Label>
      <Textarea
        ref={textareaRef}
        id={`${id}-text`}
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        rows={4}
        className="max-h-80 min-h-28 bg-background wrap-anywhere"
      />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" variant="secondary" disabled={text.trim() === ""} onClick={() => onAdd(text)}>
          Add lines
        </Button>
      </div>
    </div>
  );
};
