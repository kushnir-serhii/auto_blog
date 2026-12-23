"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { BrandDedupeField } from "@/features/brands/brand-dedupe-field";
import { BrandFieldError } from "@/features/brands/brand-field-error";
import { BrandFormResult } from "@/features/brands/brand-form-result";
import { BrandSourceList } from "@/features/brands/brand-source-list";
import type { SourceRow } from "@/features/brands/brand-source-list";
import { BrandScheduleTimeFields } from "@/features/brands/brand-schedule-time-fields";
import { formatSourceCount } from "@/features/brands/format";
import { CADENCE_OPTIONS, cadenceHint, timeZoneOptions } from "@/features/brands/schedule-form-state";
import type { ScheduleErrors, ScheduleFormState, ScheduleFormValues } from "@/features/brands/schedule-form-state";
import { CADENCE_PRESET_KEYS, SOURCE_KINDS } from "@/features/brands/schemas";
import type { CadencePreset, SourceKind } from "@/features/brands/schemas";
import { useBrowserTimeZone } from "@/features/brands/use-browser-time-zone";
import type { DedupeStrategyId } from "@/features/scout/strategies";

type BrandScheduleFormProps = {
  // saveScheduleAction bound to the brand id on the server.
  action: (previous: ScheduleFormState, formData: FormData) => Promise<ScheduleFormState>;
  initialValues: ScheduleFormValues;
};

type Rows = Record<SourceKind, SourceRow[]>;
type RowErrors = Record<SourceKind, Record<number, string>>;

const PRESET_ID = "schedule-preset";
const EMPTY_ROW_ERRORS: RowErrors = { rss: {}, subreddits: {}, queries: {} };

// Row ids only key rows and their errors; they never reach the DOM, so server / client ids can differ.
let lastRowId = 0;
const toRow = (value: string): SourceRow => ({ id: ++lastRowId, value });
const toRows = (sources: ScheduleFormValues["sources"]): Rows => ({
  rss: sources.rss.map(toRow),
  subreddits: sources.subreddits.map(toRow),
  queries: sources.queries.map(toRow),
});

// Issue indexes → row ids, using the rows as submitted.
const toRowErrors = (errors: ScheduleErrors, rows: Rows): RowErrors => {
  const result: RowErrors = { rss: {}, subreddits: {}, queries: {} };
  for (const kind of SOURCE_KINDS) {
    for (const [index, message] of Object.entries(errors.rows[kind])) {
      const row = rows[kind][Number(index)];
      if (row) result[kind][row.id] = message;
    }
  }
  return result;
};

const isCadencePreset = (value: string): value is CadencePreset => CADENCE_PRESET_KEYS.some((key) => key === value);

// Controlled form: rows and cadence live in state, so nothing is lost when a save fails. The cadence is
// the on / off control (Manual only = off). Uses noValidate: every message comes from the shared schema.
export const BrandScheduleForm = ({ action, initialValues }: BrandScheduleFormProps) => {
  const [state, formAction, isPending] = useActionState(action, { status: "idle" });
  const [preset, setPreset] = useState<CadencePreset>(initialValues.preset);
  const [runHour, setRunHour] = useState(initialValues.runHour);
  // null = not picked yet: follow the browser's zone once it's known (never-saved schedules only).
  const [zoneChoice, setZoneChoice] = useState<string | null>(
    initialValues.preferBrowserZone ? null : initialValues.timezone,
  );
  const [dedupe, setDedupe] = useState<DedupeStrategyId>(initialValues.dedupe);
  const browserZone = useBrowserTimeZone();
  const [rows, setRows] = useState<Rows>(() => toRows(initialValues.sources));
  const [rowErrors, setRowErrors] = useState<RowErrors>(EMPTY_ROW_ERRORS);
  const [handledState, setHandledState] = useState(state);
  const formRef = useRef<HTMLFormElement>(null);

  // A new result from the action: saved → take the stored (trimmed) values; error → pin row messages
  // to the rows they belong to, so removing a row above doesn't move them.
  if (state !== handledState) {
    setHandledState(state);
    if (state.status === "saved") {
      setPreset(state.values.preset);
      setRunHour(state.values.runHour);
      setZoneChoice(state.values.timezone);
      setDedupe(state.values.dedupe);
      setRows(toRows(state.values.sources));
      setRowErrors(EMPTY_ROW_ERRORS);
    } else if (state.status === "error") {
      setRowErrors(toRowErrors(state.errors, rows));
    }
  }

  // After a failed save, move focus to the first field that needs fixing.
  useEffect(() => {
    if (state.status !== "error") return;
    formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [state]);

  const errors = state.status === "error" && !isPending ? state.errors : null;
  const timezone = zoneChoice ?? browserZone ?? initialValues.timezone;
  const zones = timeZoneOptions([browserZone, initialValues.timezone, timezone]);
  const total = SOURCE_KINDS.reduce((sum, kind) => sum + rows[kind].length, 0);
  const hintId = `${PRESET_ID}-hint`;
  const presetErrorId = `${PRESET_ID}-error`;

  const clearRowError = (kind: SourceKind, id: number) =>
    setRowErrors((current) => {
      if (current[kind][id] === undefined) return current;
      const next = { ...current[kind] };
      delete next[id];
      return { ...current, [kind]: next };
    });

  // Submitted from onSubmit (not <form action>) so React doesn't reset the form afterwards: a reset
  // puts the controlled cadence select back to its first value while the state still says otherwise.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  };

  const listHandlers = (kind: SourceKind) => ({
    onAdd: () => setRows((current) => ({ ...current, [kind]: [...current[kind], toRow("")] })),
    onRemove: (index: number) =>
      setRows((current) => ({ ...current, [kind]: current[kind].filter((_, position) => position !== index) })),
    onReplace: (values: string[]) =>
      setRows((current) => {
        // Keep ids (and their errors) for rows that are still there.
        const unused = [...current[kind]];
        const next = values.map((value) => {
          const index = unused.findIndex((row) => row.value === value);
          return index === -1 ? toRow(value) : (unused.splice(index, 1)[0] ?? toRow(value));
        });
        return { ...current, [kind]: next };
      }),
    onRowEdit: (id: number, value: string) => {
      setRows((current) => ({ ...current, [kind]: current[kind].map((row) => (row.id === id ? { ...row, value } : row)) }));
      clearRowError(kind, id);
    },
  });

  return (
    <form ref={formRef} onSubmit={submit} noValidate aria-busy={isPending} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Label htmlFor={PRESET_ID}>Cadence</Label>
        <NativeSelect
          id={PRESET_ID}
          name="preset"
          value={preset}
          onChange={(event) => {
            if (isCadencePreset(event.target.value)) setPreset(event.target.value);
          }}
          aria-invalid={errors?.preset ? true : undefined}
          aria-describedby={errors?.preset ? `${hintId} ${presetErrorId}` : hintId}
          className="w-full sm:max-w-xs"
        >
          {CADENCE_OPTIONS.map((option) => (
            <NativeSelectOption key={option.preset} value={option.preset}>
              {option.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <p id={hintId} className="text-sm wrap-anywhere text-muted-foreground">
          {cadenceHint(preset, runHour, timezone)}
        </p>
        <BrandFieldError id={presetErrorId} message={errors?.preset} />
      </div>

      {preset === "manual" ? (
        // Kept while the schedule is off, so turning it back on starts from the same time.
        <>
          <input type="hidden" name="runHour" value={String(runHour)} />
          <input type="hidden" name="timezone" value={timezone} />
        </>
      ) : (
        <BrandScheduleTimeFields
          preset={preset}
          runHour={runHour}
          timezone={timezone}
          timeZoneOptions={zones}
          runHourError={errors?.runHour}
          timezoneError={errors?.timezone}
          onRunHourChange={setRunHour}
          onTimezoneChange={setZoneChoice}
        />
      )}

      <BrandDedupeField value={dedupe} error={errors?.dedupe} onChange={setDedupe} />

      <div className="flex flex-col gap-6">
        <div className="space-y-1">
          <div className="flex items-baseline justify-between gap-4">
            <h3 className="text-sm font-semibold">Sources</h3>
            <span className="text-sm tabular-nums text-muted-foreground">{formatSourceCount(total)}</span>
          </div>
          <p className="text-sm text-muted-foreground">
            What the scout reads on each run. Up to 20 in each list; at least one in total to turn the schedule on.
          </p>
        </div>
        <BrandFieldError id="schedule-sources-error" message={errors?.sources} />
        <div className="flex flex-col gap-6 divide-y divide-border [&>*:not(:last-child)]:pb-6">
          {SOURCE_KINDS.map((kind) => (
            <BrandSourceList
              key={kind}
              kind={kind}
              rows={rows[kind]}
              rowErrors={rowErrors[kind]}
              listError={errors?.lists[kind]}
              {...listHandlers(kind)}
            />
          ))}
        </div>
      </div>

      <BrandFormResult state={state} pending={isPending} savedMessage="Schedule saved." />
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending ? <Loader2Icon aria-hidden className="animate-spin" /> : null}
          {isPending ? "Saving…" : "Save schedule"}
        </Button>
      </div>
    </form>
  );
};
