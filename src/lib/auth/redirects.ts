// Pure helpers for auth redirects: where to send the user after sign-in and how to build
// the magic-link callback URL. No Next.js or Supabase imports so they unit-test in plain Node.

export const AFTER_SIGN_IN_PATH = "/topics";
export const LOGIN_PATH = "/login";
export const AUTH_CALLBACK_PATH = "/auth/callback";

// Errors the callback reports to /login; the page maps them to fixed copy (never echoes input).
export const LOGIN_ERRORS = ["link_invalid", "not_configured"] as const;
export type LoginError = (typeof LOGIN_ERRORS)[number];

const PLACEHOLDER_ORIGIN = "http://placeholder.invalid";

// Only same-origin relative paths pass ("/topics?x=1"); anything else ("//evil.com", "/\\evil.com",
// "https://evil.com", "javascript:…", control characters) falls back to AFTER_SIGN_IN_PATH.
export const safeNextPath = (next: string | null | undefined): string => {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return AFTER_SIGN_IN_PATH;
  }
  // Control characters and whitespace (code points 0-32 and 127) never belong in a redirect path.
  if ([...next].some((char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127)) {
    return AFTER_SIGN_IN_PATH;
  }
  let parsed: URL;
  try {
    parsed = new URL(next, PLACEHOLDER_ORIGIN);
  } catch {
    return AFTER_SIGN_IN_PATH;
  }
  if (parsed.origin !== PLACEHOLDER_ORIGIN) return AFTER_SIGN_IN_PATH;
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
};

type HeaderReader = { get: (name: string) => string | null };

const toHttpOrigin = (value: string): string | null => {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
};

// Origin of the incoming request: the `Origin` header (sent with server-action POSTs), else
// `x-forwarded-proto` + `x-forwarded-host` / `host`. Supabase still checks the final callback
// URL against its redirect allow-list, so a spoofed header can't send the link elsewhere.
export const getRequestOrigin = (headers: HeaderReader): string | null => {
  const origin = headers.get("origin");
  if (origin) {
    const parsed = toHttpOrigin(origin);
    if (parsed) return parsed;
  }
  const host = (headers.get("x-forwarded-host") ?? headers.get("host"))?.split(",")[0]?.trim();
  if (!host) return null;
  const proto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "http";
  return toHttpOrigin(`${proto}://${host}`);
};

export const buildAuthCallbackUrl = (origin: string, next: string = AFTER_SIGN_IN_PATH): string => {
  const url = new URL(AUTH_CALLBACK_PATH, origin);
  url.searchParams.set("next", safeNextPath(next));
  return url.toString();
};

export const buildLoginErrorPath = (error: LoginError): string => `${LOGIN_PATH}?error=${error}`;
