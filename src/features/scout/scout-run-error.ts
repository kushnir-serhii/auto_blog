// Failures of a scout run that a retry can't fix. The `scout-run` task maps them to
// AbortTaskRunError (no retry); every other error is retried.

export const SCOUT_RUN_ERROR_CODES = ["brand_not_found", "job_mismatch", "no_sources", "insufficient_coins"] as const;
export type ScoutRunErrorCode = (typeof SCOUT_RUN_ERROR_CODES)[number];

export class ScoutRunError extends Error {
  readonly code: ScoutRunErrorCode;
  readonly retryable = false;

  constructor(code: ScoutRunErrorCode, message: string) {
    super(message);
    this.name = "ScoutRunError";
    this.code = code;
  }
}

export const isNonRetryableScoutError = (error: unknown): error is ScoutRunError =>
  error instanceof ScoutRunError && !error.retryable;
