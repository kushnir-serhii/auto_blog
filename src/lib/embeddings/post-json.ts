import type { EmbeddingFetch } from "@/lib/embeddings/embedding-provider";
import { EmbeddingError } from "@/lib/embeddings/embedding-error";
import type { DedupeProvider } from "@/lib/embeddings/providers";

// The one HTTP helper of the embedding clients: JSON POST with a timeout over the whole request
// (body included); network, timeout, non-2xx and non-JSON answers become an EmbeddingError.

const ERROR_SNIPPET_MAX = 200;

type PostJsonInput = {
  provider: DedupeProvider;
  url: string;
  headers: Record<string, string>;
  body: unknown;
  timeoutMs: number;
  fetch?: EmbeddingFetch;
};

const isTimeout = (error: unknown): boolean =>
  error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");

export const postJson = async ({ provider, url, headers, body, timeoutMs, fetch: fetchImpl }: PostJsonInput): Promise<unknown> => {
  const doFetch: EmbeddingFetch = fetchImpl ?? ((input, init) => fetch(input, init));
  const signal = AbortSignal.timeout(timeoutMs);
  let text: string;
  let response: Response;
  try {
    response = await doFetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal,
    });
    text = await response.text();
  } catch (error) {
    if (isTimeout(error) || signal.aborted) throw new EmbeddingError(provider, "timeout", `no answer in ${timeoutMs} ms`);
    throw new EmbeddingError(provider, "network", error instanceof Error ? error.message : String(error));
  }
  if (!response.ok) {
    throw new EmbeddingError(provider, "http", `HTTP ${response.status}: ${text.slice(0, ERROR_SNIPPET_MAX)}`, response.status);
  }
  try {
    const json: unknown = JSON.parse(text);
    return json;
  } catch {
    throw new EmbeddingError(provider, "invalid_response", "response is not JSON", response.status);
  }
};
