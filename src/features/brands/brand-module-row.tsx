"use client";

import { useOptimistic, useState, useTransition } from "react";
import type { ReactNode } from "react";
import { CircleAlertIcon, Loader2Icon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import type { ModuleToggleState } from "@/features/brands/module-toggle-state";
import type { ModuleKey } from "@/lib/db/brands";

type BrandModuleRowProps = {
  module: ModuleKey;
  label: string;
  description: string;
  enabled: boolean;
  // Not built yet: the switch shows the stored state but can't be changed.
  available: boolean;
  // setModuleEnabledAction bound to the brand id and module on the server.
  action: (enabled: boolean) => Promise<ModuleToggleState>;
  // Module settings shown under the switch (e.g. the Blog writer form).
  children?: ReactNode;
};

// One module with its switch. Saves on toggle (no Save button): the switch flips at once, rolls back
// if the save fails, and the result is announced.
export const BrandModuleRow = ({ module, label, description, enabled, available, action, children }: BrandModuleRowProps) => {
  const [optimisticEnabled, setOptimisticEnabled] = useOptimistic(enabled);
  const [state, setState] = useState<ModuleToggleState>({ status: "idle" });
  const [isPending, startTransition] = useTransition();
  const id = `module-${module}`;
  const describedBy = [`${id}-description`, available ? null : `${id}-later`, state.status === "error" ? `${id}-error` : null]
    .filter(Boolean)
    .join(" ");

  // While a save is in flight further toggles are ignored (the switch stays focusable, not disabled).
  const toggle = (next: boolean) => {
    if (isPending) return;
    startTransition(async () => {
      setOptimisticEnabled(next);
      setState(await action(next));
    });
  };

  return (
    <li className="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={id} id={`${id}-label`} className="text-sm font-medium">
              {label}
            </label>
            {available ? null : (
              <Badge id={`${id}-later`} variant="secondary">
                Coming later
              </Badge>
            )}
          </div>
          <p id={`${id}-description`} className="text-sm text-muted-foreground">
            {description}
          </p>
        </div>
        {/* The switch's hit area is 44px tall (see the primitive); the wrapper keeps the row aligned. */}
        <div className="flex h-touch shrink-0 items-center gap-2 px-3">
          {isPending ? <Loader2Icon aria-hidden className="size-4 animate-spin text-muted-foreground" /> : null}
          <Switch
            id={id}
            checked={optimisticEnabled}
            onCheckedChange={toggle}
            disabled={!available}
            aria-busy={isPending || undefined}
            aria-labelledby={`${id}-label`}
            aria-describedby={describedBy}
          />
        </div>
      </div>
      <div role="status" aria-live="polite" className="sr-only">
        {isPending ? `Saving ${label}…` : state.status === "saved" ? `${label} ${state.enabled ? "on" : "off"}.` : ""}
      </div>
      <div role="alert" className="empty:hidden">
        {state.status === "error" && !isPending ? (
          <p id={`${id}-error`} className="flex items-start gap-2 text-sm text-destructive">
            <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 wrap-anywhere">{state.message}</span>
          </p>
        ) : null}
      </div>
      {children ? <div className="pt-2">{children}</div> : null}
    </li>
  );
};
