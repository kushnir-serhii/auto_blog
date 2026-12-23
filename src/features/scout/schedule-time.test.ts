import { describe, expect, it } from "vitest";
import {
  describeRunTimes,
  effectiveRunHour,
  isScheduleDue,
  isValidTimeZone,
  localHour,
  parseScheduleCron,
  runHours,
  scheduleCron,
} from "@/features/scout/schedule-time";
import type { DueCheckSchedule, ScheduleCadence } from "@/features/scout/schedule-time";

// Schedule run times and the dispatcher's due check (spec 004 slice 5). Pure: no DB, no network.

const HOUR_MS = 3_600_000;

const schedule = (cadence: ScheduleCadence, runHour: number | null, timezone: string, active = true): DueCheckSchedule => ({
  active,
  cron: runHour === null ? "0 7 * * *" : scheduleCron(cadence, runHour),
  runHour,
  timezone,
});

// UTC hours ("HH" or "MM-DD HH") at which the schedule is due between start (inclusive) and end.
const dueHours = (input: DueCheckSchedule, startIso: string, endIso: string): string[] => {
  const out: string[] = [];
  for (let t = Date.parse(startIso); t < Date.parse(endIso); t += HOUR_MS) {
    const now = new Date(t);
    if (isScheduleDue(input, now)) out.push(now.toISOString().slice(5, 13).replace("T", " "));
  }
  return out;
};

describe("runHours / scheduleCron / describeRunTimes", () => {
  it("lists the sorted local hours per cadence, starting at the run hour", () => {
    expect(runHours("daily_0700", 9)).toEqual([9]);
    expect(runHours("every_12h", 9)).toEqual([9, 21]);
    expect(runHours("every_12h", 15)).toEqual([3, 15]);
    expect(runHours("every_6h", 3)).toEqual([3, 9, 15, 21]);
    expect(runHours("every_6h", 20)).toEqual([2, 8, 14, 20]);
    expect(() => runHours("daily_0700", 24)).toThrow(RangeError);
    expect(() => runHours("daily_0700", 1.5)).toThrow(RangeError);
  });

  it("writes the cron in local hours", () => {
    expect(scheduleCron("daily_0700", 7)).toBe("0 7 * * *");
    expect(scheduleCron("every_12h", 9)).toBe("0 9,21 * * *");
    expect(scheduleCron("every_6h", 0)).toBe("0 0,6,12,18 * * *");
  });

  it("describes the run times", () => {
    expect(describeRunTimes("daily_0700", 9, "Europe/Kyiv")).toBe("09:00, Europe/Kyiv");
    expect(describeRunTimes("every_12h", 9, "Europe/Kyiv")).toBe("09:00 and 21:00, Europe/Kyiv");
    expect(describeRunTimes("every_6h", 3, "UTC")).toBe("03:00, 09:00, 15:00 and 21:00, UTC");
  });

  it("parses generated and pre-004 preset crons, rejects others", () => {
    expect(parseScheduleCron("0 7 * * *")).toEqual({ cadence: "daily_0700", firstHour: 7 });
    expect(parseScheduleCron("0 */12 * * *")).toEqual({ cadence: "every_12h", firstHour: 0 });
    expect(parseScheduleCron("0  */6 * * * ")).toEqual({ cadence: "every_6h", firstHour: 0 });
    expect(parseScheduleCron("0 3,15 * * *")).toEqual({ cadence: "every_12h", firstHour: 3 });
    expect(parseScheduleCron("0 2,8,14,20 * * *")).toEqual({ cadence: "every_6h", firstHour: 2 });
    for (const cron of ["*/5 * * * *", "0 3,14 * * *", "0 */8 * * *", "0 25 * * *", "30 7 * * *", "0 7 * * 1"]) {
      expect(parseScheduleCron(cron)).toBeNull();
    }
  });

  it("takes the run hour from run_hour, else from the stored cron", () => {
    expect(effectiveRunHour({ cron: "0 9,21 * * *", runHour: 21 })).toBe(21);
    expect(effectiveRunHour({ cron: "0 7 * * *", runHour: null })).toBe(7);
    expect(effectiveRunHour({ cron: "0 */12 * * *", runHour: null })).toBe(0);
    expect(effectiveRunHour({ cron: "0 */6 * * *", runHour: null })).toBe(0);
    expect(effectiveRunHour({ cron: "*/5 * * * *", runHour: null })).toBeNull();
  });
});

describe("localHour / isValidTimeZone", () => {
  it("reads the local hour through Intl", () => {
    const now = new Date("2026-12-23T00:00:00Z");
    expect(localHour(now, "UTC")).toBe(0);
    expect(localHour(now, "Europe/Kyiv")).toBe(2);
    expect(localHour(now, "America/New_York")).toBe(19);
    expect(localHour(new Date("2026-07-01T21:00:00Z"), "Europe/Kyiv")).toBe(0);
  });

  it("validates IANA zones", () => {
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Europe/Kyiv")).toBe(true);
    expect(isValidTimeZone("Mars/Base")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });
});

describe("isScheduleDue", () => {
  const DAY_DEC = ["2026-12-23T00:00:00Z", "2026-12-24T00:00:00Z"] as const;
  const DAY_JUL = ["2026-07-01T00:00:00Z", "2026-07-02T00:00:00Z"] as const;

  it("UTC: daily / 12 h / 6 h fire at their hours", () => {
    expect(dueHours(schedule("daily_0700", 9, "UTC"), ...DAY_DEC)).toEqual(["12-23 09"]);
    expect(dueHours(schedule("every_12h", 9, "UTC"), ...DAY_DEC)).toEqual(["12-23 09", "12-23 21"]);
    expect(dueHours(schedule("every_6h", 3, "UTC"), ...DAY_DEC)).toEqual(["12-23 03", "12-23 09", "12-23 15", "12-23 21"]);
  });

  it("Europe/Kyiv winter (UTC+2) and summer (UTC+3)", () => {
    expect(dueHours(schedule("daily_0700", 9, "Europe/Kyiv"), ...DAY_DEC)).toEqual(["12-23 07"]);
    expect(dueHours(schedule("daily_0700", 9, "Europe/Kyiv"), ...DAY_JUL)).toEqual(["07-01 06"]);
    expect(dueHours(schedule("every_12h", 9, "Europe/Kyiv"), ...DAY_JUL)).toEqual(["07-01 06", "07-01 18"]);
    expect(dueHours(schedule("every_6h", 3, "Europe/Kyiv"), ...DAY_DEC)).toEqual(["12-23 01", "12-23 07", "12-23 13", "12-23 19"]);
    // Local midnight lands on the previous UTC day.
    expect(dueHours(schedule("daily_0700", 0, "Europe/Kyiv"), ...DAY_DEC)).toEqual(["12-23 22"]);
  });

  it("is checked at the UTC hour: a late dispatcher (:07) still counts as its hour", () => {
    const input = schedule("daily_0700", 9, "UTC");
    expect(isScheduleDue(input, new Date("2026-12-23T09:07:12Z"))).toBe(true);
    expect(isScheduleDue(input, new Date("2026-12-23T08:59:59Z"))).toBe(false);
  });

  it("DST fall-back (Europe/Kyiv, 25 Oct 2026): the repeated 03:00 fires once", () => {
    const window = ["2026-10-24T21:00:00Z", "2026-10-25T23:00:00Z"] as const;
    // 03:00 EEST = 00:00 UTC; 03:00 EET (01:00 UTC) is the repeat and is skipped.
    expect(dueHours(schedule("daily_0700", 3, "Europe/Kyiv"), ...window)).toEqual(["10-25 00"]);
    expect(dueHours(schedule("daily_0700", 4, "Europe/Kyiv"), ...window)).toEqual(["10-25 02"]);
    expect(dueHours(schedule("every_6h", 3, "Europe/Kyiv"), ...window)).toEqual([
      "10-25 00",
      "10-25 07",
      "10-25 13",
      "10-25 19",
    ]);
  });

  it("DST spring-forward (Europe/Kyiv, 29 Mar 2026): the missing 03:00 runs at 04:00 local, once", () => {
    const window = ["2026-03-28T21:00:00Z", "2026-03-29T23:00:00Z"] as const;
    // 02:00 EET = 00:00 UTC, then 04:00 EEST = 01:00 UTC: local 03:00 doesn't exist.
    expect(dueHours(schedule("daily_0700", 3, "Europe/Kyiv"), ...window)).toEqual(["03-29 01"]);
    expect(dueHours(schedule("daily_0700", 4, "Europe/Kyiv"), ...window)).toEqual(["03-29 01"]);
    expect(dueHours(schedule("daily_0700", 9, "Europe/Kyiv"), ...window)).toEqual(["03-29 06"]);
  });

  it("America/New_York: EST and EDT", () => {
    expect(dueHours(schedule("daily_0700", 9, "America/New_York"), ...DAY_DEC)).toEqual(["12-23 14"]);
    expect(dueHours(schedule("every_12h", 9, "America/New_York"), ...DAY_JUL)).toEqual(["07-01 01", "07-01 13"]);
  });

  it("half-hour zones run at HH:30 local (Asia/Kolkata 09:00 → 04:00 UTC = 09:30 IST)", () => {
    expect(dueHours(schedule("daily_0700", 9, "Asia/Kolkata"), ...DAY_DEC)).toEqual(["12-23 04"]);
  });

  it("old rows (run_hour null, UTC) are due exactly at the old preset hours", () => {
    const old = (cron: string): DueCheckSchedule => ({ active: true, cron, runHour: null, timezone: "UTC" });
    expect(dueHours(old("0 7 * * *"), ...DAY_DEC)).toEqual(["12-23 07"]);
    expect(dueHours(old("0 */12 * * *"), ...DAY_DEC)).toEqual(["12-23 00", "12-23 12"]);
    expect(dueHours(old("0 */6 * * *"), ...DAY_DEC)).toEqual(["12-23 00", "12-23 06", "12-23 12", "12-23 18"]);
  });

  it("inactive, manual, unknown-cron and invalid-zone schedules are never due", () => {
    expect(dueHours(schedule("every_6h", 0, "UTC", false), ...DAY_DEC)).toEqual([]);
    // A manual row: inactive with the placeholder cron.
    expect(dueHours({ active: false, cron: "0 7 * * *", runHour: null, timezone: "UTC" }, ...DAY_DEC)).toEqual([]);
    expect(dueHours({ active: true, cron: "*/5 * * * *", runHour: 7, timezone: "UTC" }, ...DAY_DEC)).toEqual([]);
    expect(dueHours({ active: true, cron: "0 7 * * *", runHour: 7, timezone: "Mars/Base" }, ...DAY_DEC)).toEqual([]);
  });
});
