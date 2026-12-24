import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { dispatchDueScouts, scoutJobIdForHour, scoutRunKey, STUCK_JOB_AFTER_MS } from "@/features/scout/dispatch-due-scouts";
import type { DispatchDb, ScoutTriggerItem } from "@/features/scout/dispatch-due-scouts";
import { scheduleCron, utcHourStart } from "@/features/scout/schedule-time";
import { createJob, setJobStatus } from "@/lib/db/jobs";
import type { JobStatus } from "@/lib/db/jobs";
import { ensureOwner } from "@/lib/db/owner";
import type { ActiveSchedule, LatestScoutJob } from "@/lib/db/scout-tasks";
import { createLocalServiceClient, getLocalDbConfig, isLocalDbReachable } from "@/lib/db/test-utils/local-db";

// Hourly scout dispatcher (spec 004 slice 5): fake DB + fake trigger, then the same dispatch on the
// local Supabase stack (skipped, not failed, when it isn't up). Trigger.dev is never called.

const config = getLocalDbConfig();
// The fake-DB suite never touches the client; a local client is just a typed placeholder.
const placeholderClient = createLocalServiceClient(config);

const NOW = new Date("2026-12-23T07:00:04Z");
const HOUR = "2026-12-23T07:00:00.000Z";

const active = (brandId: string, cron: string, runHour: number | null, timezone = "UTC"): ActiveSchedule => ({
  brandId,
  ownerId: randomUUID(),
  cron,
  runHour,
  timezone,
  dedupe: "basic",
});

type FailCall = { jobId: string; staleBefore: string };

// `failStuckJob` records its calls; `failResult` decides what it returns (or throws) per job id.
const fakeDb = (
  schedules: ActiveSchedule[],
  jobs: Record<string, LatestScoutJob> = {},
  failCalls: FailCall[] = [],
  failResult: (jobId: string) => boolean = () => true,
): DispatchDb => ({
  listActiveSchedules: async () => schedules,
  getLatestScoutJob: async (_client, brandId) => jobs[brandId] ?? null,
  failStuckJob: async (_client, jobId, staleBefore) => {
    failCalls.push({ jobId, staleBefore });
    return failResult(jobId);
  },
});

const recorder = () => {
  const calls: ScoutTriggerItem[][] = [];
  const trigger = async (items: ScoutTriggerItem[]): Promise<void> => {
    calls.push(items);
  };
  return { calls, trigger };
};

const job = (id: string, status: JobStatus, minutesAgo: number): LatestScoutJob => {
  const at = new Date(NOW.getTime() - minutesAgo * 60_000).toISOString();
  return { id, status, createdAt: at, updatedAt: at };
};

describe("dispatchDueScouts (fake DB)", () => {
  const dueUtc = randomUUID(); // daily 07 UTC (old row)
  const dueKyiv = randomUUID(); // daily 09 Kyiv = 07 UTC in December
  const notDue = randomUUID(); // daily 09 UTC
  const schedules = [
    active(dueUtc, "0 7 * * *", null),
    active(dueKyiv, scheduleCron("daily_0700", 9), 9, "Europe/Kyiv"),
    active(notDue, scheduleCron("daily_0700", 9), 9),
  ];

  it("triggers each due brand once, with job id and idempotency key from brand + UTC hour", async () => {
    const { calls, trigger } = recorder();
    const result = await dispatchDueScouts({ now: NOW, client: placeholderClient, trigger, db: fakeDb(schedules) });

    expect(result).toMatchObject({ hour: HOUR, active: 3, due: 2, skipped: [], stuckJobIds: [] });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual([
      { payload: { brandId: dueUtc, jobId: scoutJobIdForHour(dueUtc, HOUR) }, idempotencyKey: `${dueUtc}:${HOUR}` },
      { payload: { brandId: dueKyiv, jobId: scoutJobIdForHour(dueKyiv, HOUR) }, idempotencyKey: `${dueKyiv}:${HOUR}` },
    ]);
    expect(calls.flat().some((item) => item.payload.brandId === notDue)).toBe(false);
    // Scheduled runs never carry a focus (006): that's for Search now only.
    expect(calls.flat().every((item) => !("focus" in item.payload))).toBe(true);
  });

  it("a second dispatch in the same hour produces the same job ids and keys", async () => {
    const first = recorder();
    const second = recorder();
    await dispatchDueScouts({ now: NOW, client: placeholderClient, trigger: first.trigger, db: fakeDb(schedules) });
    await dispatchDueScouts({
      now: new Date("2026-12-23T07:41:00Z"),
      client: placeholderClient,
      trigger: second.trigger,
      db: fakeDb(schedules),
    });
    expect(second.calls).toEqual(first.calls);
    // A different hour gives different ids.
    expect(scoutJobIdForHour(dueUtc, "2026-12-24T07:00:00.000Z")).not.toBe(scoutJobIdForHour(dueUtc, HOUR));
    expect(scoutRunKey(dueUtc, HOUR)).toBe(`${dueUtc}:${HOUR}`);
  });

  it("skips a brand whose run is still in progress, or whose job for this hour exists", async () => {
    const { calls, trigger } = recorder();
    const jobs = {
      [dueUtc]: job(randomUUID(), "running", 3),
      [dueKyiv]: job(scoutJobIdForHour(dueKyiv, HOUR), "succeeded", 0),
    };
    const result = await dispatchDueScouts({ now: NOW, client: placeholderClient, trigger, db: fakeDb(schedules, jobs) });
    expect(result.skipped).toEqual([
      { brandId: dueUtc, reason: "run_in_progress" },
      { brandId: dueKyiv, reason: "already_started" },
    ]);
    expect(result.triggered).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("marks a stuck job failed before starting a new run and reports it; finished jobs don't block", async () => {
    const { calls, trigger } = recorder();
    const failCalls: FailCall[] = [];
    const stuck = job(randomUUID(), "queued", STUCK_JOB_AFTER_MS / 60_000 + 1);
    const jobs = { [dueUtc]: stuck, [dueKyiv]: job(randomUUID(), "failed", 1) };
    const result = await dispatchDueScouts({
      now: NOW,
      client: placeholderClient,
      trigger,
      db: fakeDb(schedules, jobs, failCalls),
    });
    expect(failCalls).toEqual([{ jobId: stuck.id, staleBefore: new Date(NOW.getTime() - STUCK_JOB_AFTER_MS).toISOString() }]);
    expect(result.stuckJobIds).toEqual([stuck.id]);
    expect(calls[0]?.map((item) => item.payload.brandId)).toEqual([dueUtc, dueKyiv]);
  });

  it("skips a brand whose stuck job moved on meanwhile or couldn't be marked failed", async () => {
    const { calls, trigger } = recorder();
    const movedOn = job(randomUUID(), "running", 20);
    const broken = job(randomUUID(), "queued", 30);
    const jobs = { [dueUtc]: movedOn, [dueKyiv]: broken };
    const result = await dispatchDueScouts({
      now: NOW,
      client: placeholderClient,
      trigger,
      db: fakeDb(schedules, jobs, [], (jobId) => {
        if (jobId === broken.id) throw new Error("db down");
        return false;
      }),
    });
    expect(result.skipped).toEqual([
      { brandId: dueUtc, reason: "run_in_progress" },
      { brandId: dueKyiv, reason: "stuck_job_not_cleared" },
    ]);
    expect(result.stuckJobIds).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("reports an invalid time zone and doesn't trigger when nothing is due", async () => {
    const bad = randomUUID();
    const { calls, trigger } = recorder();
    const result = await dispatchDueScouts({
      now: new Date("2026-12-23T08:00:00Z"),
      client: placeholderClient,
      trigger,
      db: fakeDb([...schedules, active(bad, "0 8 * * *", 8, "Mars/Base")]),
    });
    expect(result).toMatchObject({ due: 0, triggered: [], skipped: [{ brandId: bad, reason: "invalid_timezone" }] });
    expect(calls).toEqual([]);
  });
});

const reachable = await isLocalDbReachable(config);

describe.skipIf(!reachable)("dispatchDueScouts on the local DB", () => {
  const service = createLocalServiceClient(config);
  const owners: string[] = [];

  afterAll(async () => {
    await Promise.all(owners.map((id) => service.auth.admin.deleteUser(id)));
  }, 60_000);

  it("triggers due brands once per hour and skips a running one", async () => {
    const seeded = await ensureOwner(service, `dispatch-${randomUUID()}@example.test`);
    owners.push(seeded.userId);
    const [calmisu, freelancer] = seeded.brands.map((brand) => brand.id);
    if (!calmisu || !freelancer) throw new Error("seed brands missing");

    // Real time, so job timestamps (set by the DB) line up with the dispatcher's clock.
    const now = new Date();
    const hour = utcHourStart(now).toISOString();
    const dueHour = now.getUTCHours();
    const otherHour = (dueHour + 1) % 24;
    const updates = await Promise.all([
      service
        .from("scout_schedules")
        .update({ active: true, cron: scheduleCron("daily_0700", dueHour), run_hour: dueHour, timezone: "UTC" })
        .eq("brand_id", calmisu),
      service
        .from("scout_schedules")
        .update({ active: true, cron: scheduleCron("daily_0700", otherHour), run_hour: otherHour, timezone: "UTC" })
        .eq("brand_id", freelancer),
    ]);
    for (const result of updates) if (result.error) throw new Error(result.error.message);

    // Other suites' brands may be due too; only ours are checked.
    const mine = (calls: ScoutTriggerItem[][]) =>
      calls.flat().filter((item) => item.payload.brandId === calmisu || item.payload.brandId === freelancer);
    const jobId = scoutJobIdForHour(calmisu, hour);

    const first = recorder();
    await dispatchDueScouts({ now, client: service, trigger: first.trigger });
    expect(mine(first.calls)).toEqual([{ payload: { brandId: calmisu, jobId }, idempotencyKey: `${calmisu}:${hour}` }]);

    // scout-run creates the job with the dispatcher's id; a re-dispatch in the same hour skips the brand.
    await createJob(service, { id: jobId, ownerId: seeded.userId, brandId: calmisu, kind: "scout", estCoins: 5 });
    await setJobStatus(service, jobId, "running");
    const again = recorder();
    const repeat = await dispatchDueScouts({ now, client: service, trigger: again.trigger });
    expect(mine(again.calls)).toEqual([]);
    expect(repeat.skipped).toContainEqual({ brandId: calmisu, reason: "already_started" });

    // A newer run (e.g. Search now) still running: skipped as in progress. One active scout job per
    // brand (006), so this hour's job finishes first.
    await setJobStatus(service, jobId, "succeeded");
    const manual = await createJob(service, { ownerId: seeded.userId, brandId: calmisu, kind: "scout", estCoins: 5 });
    await setJobStatus(service, manual.id, "running");
    const third = recorder();
    const busy = await dispatchDueScouts({ now, client: service, trigger: third.trigger });
    expect(mine(third.calls)).toEqual([]);
    expect(busy.skipped).toContainEqual({ brandId: calmisu, reason: "run_in_progress" });

    // A stuck run (queued, unchanged for 20 minutes): marked failed ("stuck"), then a new run starts.
    await setJobStatus(service, manual.id, "succeeded");
    const staleAt = new Date(now.getTime() - 20 * 60_000).toISOString();
    const stuck = await service
      .from("jobs")
      .insert({ owner_id: seeded.userId, brand_id: calmisu, kind: "scout", status: "queued", updated_at: staleAt })
      .select("id")
      .single();
    if (stuck.error) throw new Error(stuck.error.message);
    const fourth = recorder();
    const replaced = await dispatchDueScouts({ now, client: service, trigger: fourth.trigger });
    expect(replaced.stuckJobIds).toContain(stuck.data.id);
    expect(mine(fourth.calls).map((item) => item.payload.brandId)).toEqual([calmisu]);
    const row = await service.from("jobs").select("status, error").eq("id", stuck.data.id).single();
    expect(row.data).toEqual({ status: "failed", error: "stuck" });
    // The brand has no active scout job left, so scout-run can create its job.
    const next = await createJob(service, { ownerId: seeded.userId, brandId: calmisu, kind: "scout", estCoins: 5 });
    await setJobStatus(service, next.id, "succeeded");
  }, 60_000);
});
