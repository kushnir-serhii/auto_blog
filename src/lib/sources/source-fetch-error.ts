// Typed failure of one source fetch; `fetchAllSources` reports it per source instead of failing the run.

export const SOURCE_ERROR_CODES = ["http", "timeout", "too_large", "network", "parse"] as const;
export type SourceErrorCode = (typeof SOURCE_ERROR_CODES)[number];

export class SourceFetchError extends Error {
  readonly code: SourceErrorCode;
  readonly status: number | null;

  constructor(code: SourceErrorCode, message: string, status: number | null = null) {
    super(message);
    this.name = "SourceFetchError";
    this.code = code;
    this.status = status;
  }
}
