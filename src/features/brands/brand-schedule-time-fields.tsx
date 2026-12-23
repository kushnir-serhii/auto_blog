import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { BrandFieldError } from "@/features/brands/brand-field-error";
import { RUN_HOUR_OPTIONS, TIME_ZONE_HINT, runHourHint } from "@/features/brands/schedule-form-state";
import type { RunningCadencePreset } from "@/features/brands/schemas";

type BrandScheduleTimeFieldsProps = {
  preset: RunningCadencePreset;
  runHour: number;
  timezone: string;
  timeZoneOptions: readonly string[];
  runHourError: string | undefined;
  timezoneError: string | undefined;
  onRunHourChange: (hour: number) => void;
  onTimezoneChange: (zone: string) => void;
};

const RUN_HOUR_ID = "schedule-run-hour";
const TIME_ZONE_ID = "schedule-timezone";

const describedBy = (id: string, error: string | undefined): string => (error ? `${id}-hint ${id}-error` : `${id}-hint`);

// Run time + time zone of a running cadence: stacked on mobile, side by side from `sm`.
export const BrandScheduleTimeFields = ({
  preset,
  runHour,
  timezone,
  timeZoneOptions,
  runHourError,
  timezoneError,
  onRunHourChange,
  onTimezoneChange,
}: BrandScheduleTimeFieldsProps) => (
  <div className="grid gap-4 sm:max-w-xl sm:grid-cols-2">
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={RUN_HOUR_ID}>Run time</Label>
      <NativeSelect
        id={RUN_HOUR_ID}
        name="runHour"
        value={String(runHour)}
        onChange={(event) => {
          const hour = Number(event.target.value);
          if (Number.isInteger(hour)) onRunHourChange(hour);
        }}
        aria-invalid={runHourError ? true : undefined}
        aria-describedby={describedBy(RUN_HOUR_ID, runHourError)}
        className="w-full"
      >
        {RUN_HOUR_OPTIONS.map((option) => (
          <NativeSelectOption key={option.value} value={String(option.value)}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <p id={`${RUN_HOUR_ID}-hint`} className="text-sm text-muted-foreground">
        {runHourHint(preset)}
      </p>
      <BrandFieldError id={`${RUN_HOUR_ID}-error`} message={runHourError} />
    </div>

    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={TIME_ZONE_ID}>Time zone</Label>
      <NativeSelect
        id={TIME_ZONE_ID}
        name="timezone"
        value={timezone}
        onChange={(event) => onTimezoneChange(event.target.value)}
        aria-invalid={timezoneError ? true : undefined}
        aria-describedby={describedBy(TIME_ZONE_ID, timezoneError)}
        className="w-full"
      >
        {timeZoneOptions.map((zone) => (
          <NativeSelectOption key={zone} value={zone}>
            {zone}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <p id={`${TIME_ZONE_ID}-hint`} className="text-sm text-muted-foreground">
        {TIME_ZONE_HINT}
      </p>
      <BrandFieldError id={`${TIME_ZONE_ID}-error`} message={timezoneError} />
    </div>
  </div>
);
