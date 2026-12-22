// Loopback-only guard shared by the DB test harness and `pnpm db:owner`, so neither can touch a
// remote Supabase project. No imports: scripts run this file directly with Node type stripping.

const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "localhost", "[::1]"]);

// Throws for anything that isn't a loopback http(s) URL.
export const assertLocalUrl = (url: string): void => {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Expected a local Supabase URL, got an invalid URL`);
  }
  if (!["http:", "https:"].includes(parsed.protocol) || !LOOPBACK_HOSTS.has(parsed.hostname)) {
    throw new Error(`Only localhost / 127.0.0.1 Supabase URLs are allowed, got host "${parsed.hostname}"`);
  }
};
