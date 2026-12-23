// Failures of a blog write a retry can't fix (007). The `blog-write` task maps them to
// AbortTaskRunError (no retry); every other error is retried. `readable` is what the owner sees
// (also stored in `drafts.error`); `message` is the technical text for `jobs.error` and logs.

export const BLOG_WRITE_ERROR_CODES = [
  "draft_not_found",
  "job_mismatch",
  "superseded",
  "module_off",
  "insufficient_coins",
  "invalid_output",
  "generation_failed",
  "already_failed",
] as const;
export type BlogWriteErrorCode = (typeof BLOG_WRITE_ERROR_CODES)[number];

export class BlogWriteError extends Error {
  readonly code: BlogWriteErrorCode;
  readonly readable: string;
  readonly retryable = false;

  constructor(code: BlogWriteErrorCode, message: string, readable: string) {
    super(message);
    this.name = "BlogWriteError";
    this.code = code;
    this.readable = readable;
  }
}

export const isNonRetryableBlogError = (error: unknown): error is BlogWriteError =>
  error instanceof BlogWriteError && !error.retryable;
