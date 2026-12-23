import { SourceFetchError } from "@/lib/sources/source-fetch-error";

// The one HTTP helper of the source fetchers: generic User-Agent (no personal data), timeout over the
// whole request including the body, a body size cap, non-2xx → SourceFetchError. `fetch` is
// injectable so tests and fixture mode never touch the network.

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export type FetchTextOptions = {
  fetch?: FetchLike;
  timeoutMs?: number;
  maxBytes?: number;
};

export const SOURCE_TIMEOUT_MS = 8_000;
export const SOURCE_MAX_BYTES = 2 * 1024 * 1024;
export const SOURCE_USER_AGENT = "auto-blog-scout/0.1";

const tooLarge = (maxBytes: number): SourceFetchError =>
  new SourceFetchError("too_large", `response is larger than ${Math.round(maxBytes / 1024)} KB`);

const readCapped = async (response: Response, maxBytes: number): Promise<string> => {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw tooLarge(maxBytes);
  if (!response.body) return "";

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let total = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge(maxBytes);
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
};

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export const fetchText = async (url: string, accept: string, options: FetchTextOptions = {}): Promise<string> => {
  const timeoutMs = options.timeoutMs ?? SOURCE_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? SOURCE_MAX_BYTES;
  const doFetch = options.fetch ?? fetch;
  const signal = AbortSignal.timeout(timeoutMs);

  try {
    const response = await doFetch(url, {
      signal,
      redirect: "follow",
      headers: { "User-Agent": SOURCE_USER_AGENT, Accept: accept },
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new SourceFetchError("http", `HTTP ${response.status}`, response.status);
    }
    return await readCapped(response, maxBytes);
  } catch (error) {
    if (error instanceof SourceFetchError) throw error;
    if (signal.aborted) throw new SourceFetchError("timeout", `timed out after ${timeoutMs} ms`);
    throw new SourceFetchError("network", `request failed: ${describe(error)}`);
  }
};
