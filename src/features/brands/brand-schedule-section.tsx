import { InfoIcon } from "lucide-react";
import { saveScheduleAction } from "@/features/brands/actions";
import { BrandScheduleForm } from "@/features/brands/brand-schedule-form";
import { BrandSection } from "@/features/brands/brand-section";
import { scheduleToFormValues } from "@/features/brands/schedule-form-state";
import type { BrandSchedule } from "@/lib/db/brands";

type BrandScheduleSectionProps = {
  brandId: string;
  schedule: BrandSchedule | null;
};

// Notice for schedules the presets can't show as they are.
const noticeFor = (schedule: BrandSchedule | null): string | null => {
  if (!schedule) return "This brand has no schedule yet. Saving creates one.";
  if (schedule.preset === null) {
    return `This schedule uses a custom cron (${schedule.cron}). Saving replaces it with the cadence picked below.`;
  }
  return null;
};

export const BrandScheduleSection = ({ brandId, schedule }: BrandScheduleSectionProps) => {
  const notice = noticeFor(schedule);
  return (
    <BrandSection
      id="brand-schedule-heading"
      title="Scout schedule"
      description="When the scout looks for new topics for this brand, where, and how it skips repeats."
    >
      {notice ? (
        <p className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm dark:bg-muted/50">
          <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 wrap-anywhere">{notice}</span>
        </p>
      ) : null}
      <BrandScheduleForm action={saveScheduleAction.bind(null, brandId)} initialValues={scheduleToFormValues(schedule)} />
    </BrandSection>
  );
};
