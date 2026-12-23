import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { BrandFieldError } from "@/features/brands/brand-field-error";
import { DEDUPE_HINT } from "@/features/brands/schedule-form-state";
import { DEDUPE_STRATEGY_OPTIONS, dedupeStrategyOption } from "@/features/scout/dedupe/dedupe-strategy-options";
import { DEDUPE_STRATEGY_IDS } from "@/features/scout/strategies";
import type { DedupeStrategyId } from "@/features/scout/strategies";

type BrandDedupeFieldProps = {
  value: DedupeStrategyId;
  error: string | undefined;
  onChange: (value: DedupeStrategyId) => void;
};

const DEDUPE_ID = "schedule-dedupe";

const isDedupeStrategyId = (value: string): value is DedupeStrategyId => DEDUPE_STRATEGY_IDS.some((id) => id === value);

// "Duplicate check" select: shown for every cadence, since Search now uses it too.
export const BrandDedupeField = ({ value, error, onChange }: BrandDedupeFieldProps) => {
  const hintId = `${DEDUPE_ID}-hint`;
  const errorId = `${DEDUPE_ID}-error`;
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={DEDUPE_ID}>Duplicate check</Label>
      <NativeSelect
        id={DEDUPE_ID}
        name="dedupe"
        value={value}
        onChange={(event) => {
          if (isDedupeStrategyId(event.target.value)) onChange(event.target.value);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${hintId} ${errorId}` : hintId}
        className="w-full sm:max-w-xs"
      >
        {DEDUPE_STRATEGY_OPTIONS.map((option) => (
          <NativeSelectOption key={option.id} value={option.id}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <p id={hintId} className="text-sm text-muted-foreground">
        {dedupeStrategyOption(value).hint}. {DEDUPE_HINT}
      </p>
      <BrandFieldError id={errorId} message={error} />
    </div>
  );
};
