// Comparison keys for duplicate checks (cross-source dedupe here, basic dedupe in features/scout).
// Pure. The results are keys, not URLs to fetch.

// Tracking params that never change what a link points to.
const TRACKING_PARAMS = new Set(["fbclid", "gclid", "dclid", "msclkid", "mc_cid", "mc_eid", "igshid"]);

const isTrackingParam = (name: string): boolean => {
  const lower = name.toLowerCase();
  return lower.startsWith("utm_") || TRACKING_PARAMS.has(lower);
};

// `https://host/path?query`: scheme folded to https, host lowercased without `www.` and default port,
// no hash, no utm_* / click-id params, remaining params sorted, no trailing slash. Unparseable input
// falls back to its trimmed, lowercased text.
export const normalizeUrl = (value: string): string => {
  const trimmed = value.trim();
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return trimmed.toLowerCase();
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const port = url.port ? `:${url.port}` : "";
  const path = url.pathname.replace(/\/+$/, "");
  const params = [...url.searchParams.entries()]
    .filter(([name]) => !isTrackingParam(name))
    .sort(([a, av], [b, bv]) => (a === b ? av.localeCompare(bv) : a.localeCompare(b)));
  const query = params.length > 0 ? `?${new URLSearchParams(params).toString()}` : "";
  return `https://${host}${port}${path}${query}`;
};

// Lowercased (NFKC), punctuation and symbols removed, whitespace collapsed. Works for Latin and
// Cyrillic titles alike ("Як не вигоріти?" → "як не вигоріти").
export const normalizeTitle = (value: string): string =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
