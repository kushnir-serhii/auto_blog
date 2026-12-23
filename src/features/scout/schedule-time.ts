// Schedule run times for the Topic Scout (spec 004 slice 5). Pure and client-safe: the hourly
// dispatcher (`scout-dispatch`) and the schedule form (slice 6) both use it. No imports: the brand
// schemas (src/features/brands/schemas.ts) build their cadence presets from SCHEDULE_CADENCES and parse
// crons with this file, so importing them back would be circular.
//
// Model: a running cadence (the running preset keys; `daily_0700` stays the stored key for "daily" for
// compatibility, its hour now comes from `run_hour`), a run hour 0–23 and an IANA time zone.
// "Every 12 h / 6 h" start at the run hour: 12 h at 09 → 09:00 and 21:00.
//
// `scout_schedules.cron` is written from `scheduleCron()` in the schedule's LOCAL hours (`timezone`),
// not UTC, and is documentation only: the dispatcher never parses it as a cron. Rows saved before
// 004 keep their preset crons (`0 7 * * *`, `0 */12 * * *`, `0 */6 * * *`), `run_hour` null and
// timezone UTC, so they run exactly as before.
//
// Due check: the dispatcher runs at :00 UTC every hour. A schedule is due when one of its local run
// hours falls in (local hour one UTC hour ago, local hour now]. So:
// - a normal hour fires once;
// - DST fall-back (the local hour repeats): only the first of the two UTC hours fires;
// - DST spring-forward (a local hour doesn't exist): that run fires at the next local hour (e.g.
//   Europe/Kyiv 03:00 on 29 Mar 2026 runs at 04:00 EEST);
// - zones with :30 / :45 offsets (Asia/Kolkata): the dispatcher sees local HH:30, so runs happen at
//   HH:30 local.

// The running cadence preset keys (`CADENCE_PRESET_KEYS` minus "manual").
export const SCHEDULE_CADENCES = ["daily_0700", "every_12h", "every_6h"] as const;
export type ScheduleCadence = (typeof SCHEDULE_CADENCES)[number];

export const DEFAULT_TIME_ZONE = "UTC";
export const HOURS_PER_DAY = 24;

const CADENCE_STEP: Readonly<Record<ScheduleCadence, number>> = {
  daily_0700: 24,
  every_12h: 12,
  every_6h: 6,
};

export const isRunHour = (value: number): boolean => Number.isInteger(value) && value >= 0 && value < HOURS_PER_DAY;

const assertRunHour = (runHour: number): void => {
  if (!isRunHour(runHour)) throw new RangeError(`run hour must be an integer 0–23, got ${runHour}`);
};

// Sorted local run hours: daily → [h]; 12 h → [h, h+12]; 6 h → [h, h+6, h+12, h+18] (mod 24).
export const runHours = (cadence: ScheduleCadence, runHour: number): number[] => {
  assertRunHour(runHour);
  const step = CADENCE_STEP[cadence];
  const hours: number[] = [];
  for (let offset = 0; offset < HOURS_PER_DAY; offset += step) hours.push((runHour + offset) % HOURS_PER_DAY);
  return hours.sort((a, b) => a - b);
};

// The cron stored in `scout_schedules.cron`, in the LOCAL hours of the schedule's time zone (not UTC),
// e.g. `0 9,21 * * *`. Documentation only: the dispatcher uses runHours().
export const scheduleCron = (cadence: ScheduleCadence, runHour: number): string =>
  `0 ${runHours(cadence, runHour).join(",")} * * *`;

// Cadence and first hour of a stored cron: the generated form (`0 9,21 * * *`) or a pre-004 preset
// (`0 */12 * * *` → 12 h from 00). null for anything else (custom / unknown crons never run).
export const parseScheduleCron = (cron: string): { cadence: ScheduleCadence; firstHour: number } | null => {
  const match = /^0 (\S+) \* \* \*$/.exec(cron.trim().split(/\s+/).join(" "));
  const field = match?.[1];
  if (!field) return null;

  const step = /^\*\/(\d+)$/.exec(field);
  if (step) {
    const cadence = SCHEDULE_CADENCES.find((key) => CADENCE_STEP[key] === Number(step[1]));
    return cadence ? { cadence, firstHour: 0 } : null;
  }

  if (!/^\d{1,2}(,\d{1,2})*$/.test(field)) return null;
  const hours = field.split(",").map(Number);
  if (!hours.every(isRunHour)) return null;
  const first = Math.min(...hours);
  const cadence = SCHEDULE_CADENCES.find((key) => {
    const expected = runHours(key, first);
    const sorted = [...hours].sort((a, b) => a - b);
    return expected.length === sorted.length && expected.every((hour, index) => hour === sorted[index]);
  });
  return cadence ? { cadence, firstHour: first } : null;
};

export type ScheduleTimeInput = {
  cron: string;
  // null = take the hour from `cron` (rows saved before 004).
  runHour: number | null;
};

// The run hour a schedule uses: `run_hour` when set, else the first hour of the stored cron (old
// rows: daily → 7, 12 h → 0, 6 h → 0). null when the cron isn't a known cadence.
export const effectiveRunHour = (schedule: ScheduleTimeInput): number | null => {
  if (schedule.runHour !== null && isRunHour(schedule.runHour)) return schedule.runHour;
  return parseScheduleCron(schedule.cron)?.firstHour ?? null;
};

const formatters = new Map<string, Intl.DateTimeFormat>();

const hourFormatter = (timeZone: string): Intl.DateTimeFormat => {
  const cached = formatters.get(timeZone);
  if (cached) return cached;
  const formatter = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" });
  formatters.set(timeZone, formatter);
  return formatter;
};

export const isValidTimeZone = (timeZone: string): boolean => {
  if (timeZone.trim() === "") return false;
  try {
    hourFormatter(timeZone);
    return true;
  } catch {
    return false;
  }
};

// Local hour (0–23) of an instant in an IANA time zone. Throws RangeError for an unknown zone.
export const localHour = (now: Date, timeZone: string): number => {
  const part = hourFormatter(timeZone)
    .formatToParts(now)
    .find((item) => item.type === "hour");
  // Some engines print midnight as "24" even with h23; fold it back.
  return Number(part?.value ?? "0") % HOURS_PER_DAY;
};

const HOUR_MS = 3_600_000;

// Start of the UTC hour containing `now` (the dispatcher's slot).
export const utcHourStart = (now: Date): Date => new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);

export type DueCheckSchedule = ScheduleTimeInput & {
  active: boolean;
  timezone: string;
};

// Whether the dispatcher run of the UTC hour containing `now` should start this schedule. False when
// inactive, when the cron isn't a known cadence (manual rows are inactive) or the zone is invalid.
export const isScheduleDue = (schedule: DueCheckSchedule, now: Date): boolean => {
  if (!schedule.active) return false;
  const parsed = parseScheduleCron(schedule.cron);
  const runHour = effectiveRunHour(schedule);
  if (!parsed || runHour === null) return false;
  const timeZone = schedule.timezone.trim() || DEFAULT_TIME_ZONE;
  if (!isValidTimeZone(timeZone)) return false;

  const slot = utcHourStart(now);
  const current = localHour(slot, timeZone);
  const previous = localHour(new Date(slot.getTime() - HOUR_MS), timeZone);
  // Local hours that started within this UTC hour: (previous, current], cyclic. Empty on a fall-back
  // repeat (previous === current); two hours on a spring-forward jump.
  const elapsed = (current - previous + HOURS_PER_DAY) % HOURS_PER_DAY;
  const hours = runHours(parsed.cadence, runHour);
  for (let step = 1; step <= elapsed; step += 1) {
    if (hours.includes((previous + step) % HOURS_PER_DAY)) return true;
  }
  return false;
};

// 9 → "09:00".
export const formatRunHour = (hour: number): string => `${String(hour).padStart(2, "0")}:00`;

const joinList = (items: string[]): string => {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
};

// "09:00 and 21:00, Europe/Kyiv" — for the schedule form hint and the brands list.
export const describeRunTimes = (cadence: ScheduleCadence, runHour: number, timeZone: string): string =>
  `${joinList(runHours(cadence, runHour).map(formatRunHour))}, ${timeZone.trim() || DEFAULT_TIME_ZONE}`;
