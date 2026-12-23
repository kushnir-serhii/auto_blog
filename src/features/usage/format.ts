// Formatters for the Usage page. English locale, times in UTC (month totals are UTC too).

const LOCALE = "en-US";
const MIN_SHOWN_USD = 0.00001;

const integer = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const usdWhole = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
// Sub-dollar provider costs keep up to 5 decimals (cost_usd precision): $0.0012, not $0.00.
const usdSmall = new Intl.NumberFormat(LOCALE, {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 5,
});
const dateTime = new Intl.DateTimeFormat(LOCALE, {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const monthDay = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", month: "short", day: "numeric" });

export const formatUsd = (value: number): string => {
  if (value === 0) return usdWhole.format(0);
  const abs = Math.abs(value);
  if (abs < MIN_SHOWN_USD) return value < 0 ? `-<${usdSmall.format(MIN_SHOWN_USD)}` : `<${usdSmall.format(MIN_SHOWN_USD)}`;
  return abs >= 1 ? usdWhole.format(value) : usdSmall.format(value);
};

export const formatCount = (value: number): string => integer.format(value);

export const formatCoins = (value: number): string => `${integer.format(value)} ${Math.abs(value) === 1 ? "coin" : "coins"}`;

export const formatTokens = (value: number | undefined): string =>
  value === undefined ? "—" : integer.format(value);

export const formatSearches = (value: number): string =>
  `${integer.format(value)} ${value === 1 ? "search" : "searches"}`;

// "Dec 22, 14:05" (UTC).
export const formatDateTime = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : dateTime.format(date);
};

// "Dec 1" (UTC).
export const formatMonthDay = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "—" : monthDay.format(date);
};

const PROVIDER_LABELS: Record<string, string> = {
  anthropic: "Anthropic",
  voyage: "Voyage AI",
  supabase: "Supabase",
  fal: "fal.ai",
  veo: "Veo",
};

export const formatProvider = (provider: string): string => PROVIDER_LABELS[provider] ?? provider;

// "scout" → "Scout"; no job → "—".
export const formatJobKind = (kind: string | null): string =>
  kind ? `${kind.charAt(0).toUpperCase()}${kind.slice(1)}` : "—";

// Page number from `?page=`: first value of an array, positive integer, else 1.
export const parsePageParam = (value: string | string[] | undefined): number => {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d{1,6}$/.test(raw)) return 1;
  const page = Number(raw);
  return page >= 1 ? page : 1;
};

export const totalPages = (total: number, pageSize: number): number => Math.max(1, Math.ceil(total / pageSize));

// Page 1 is the bare route, so the first page has one URL.
export const usagePageHref = (page: number): string => (page <= 1 ? "/usage" : `/usage?page=${page}`);
