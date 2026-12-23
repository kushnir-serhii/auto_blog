"use client";

import { useEffect, useEffectEvent } from "react";

export type PollOptions<Target, Result> = {
  // What to poll; null = not polling. A new target (by identity) restarts the loop.
  target: Target | null;
  intervalMs: number;
  // Total time before `onTimeout`, counted from when the target was set.
  limitMs: number;
  // One check.
  check: (target: Target) => Promise<Result>;
  // Turns a thrown check into a result (e.g. an error state), so `onResult` sees every outcome.
  onError: (error: unknown) => Result;
  // Return true when polling is done (the caller then clears `target`).
  onResult: (result: Result, target: Target) => boolean;
  onTimeout: (target: Target) => void;
};

// Polls `check` every `intervalMs` (first check after one interval) until `onResult` says done or
// `limitMs` passes. Shared by Search now (scout runs) and Blog draft (007). Callbacks may change on
// every render; only `target`, `intervalMs` and `limitMs` restart the loop.
export const usePoll = <Target, Result>({
  target,
  intervalMs,
  limitMs,
  check,
  onError,
  onResult,
  onTimeout,
}: PollOptions<Target, Result>): void => {
  const runCheck = useEffectEvent((current: Target) => check(current));
  const toResult = useEffectEvent((error: unknown) => onError(error));
  const handleResult = useEffectEvent((result: Result, current: Target) => onResult(result, current));
  const handleTimeout = useEffectEvent((current: Target) => onTimeout(current));

  useEffect(() => {
    if (target === null) return;
    const current = target;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + limitMs;

    const tick = async () => {
      let result: Result;
      try {
        result = await runCheck(current);
      } catch (error) {
        result = toResult(error);
      }
      if (cancelled) return;
      if (handleResult(result, current)) return;
      if (Date.now() >= deadline) return handleTimeout(current);
      timer = setTimeout(tick, intervalMs);
    };

    timer = setTimeout(tick, intervalMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [target, intervalMs, limitMs]);
};
