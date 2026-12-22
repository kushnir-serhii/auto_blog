// Mirrors the planned `usage_events` row (spec 002). Until that table exists, events go to an
// in-memory sink; 002 swaps in a Supabase-backed sink via `setUsageSink`.

export type UsageProvider = "anthropic" | "fal" | "veo";

export type UsageUnits = {
  inputTokens?: number;
  outputTokens?: number;
  webSearches?: number;
  mode: "live" | "fixture";
  [key: string]: unknown;
};

export type UsageEvent = {
  jobId: string;
  provider: UsageProvider;
  model: string;
  units: UsageUnits;
  costUsd: number;
};

export interface UsageSink {
  recordUsage(event: UsageEvent): Promise<void>;
}

export class InMemoryUsageSink implements UsageSink {
  readonly events: UsageEvent[] = [];

  async recordUsage(event: UsageEvent): Promise<void> {
    this.events.push(event);
  }

  clear(): void {
    this.events.length = 0;
  }
}

const memorySink = new InMemoryUsageSink();
let activeSink: UsageSink = memorySink;

// Exposed for tests and for inspecting fixture runs.
export const getMemoryUsageSink = (): InMemoryUsageSink => memorySink;

export const getUsageSink = (): UsageSink => activeSink;

export const setUsageSink = (sink: UsageSink): void => {
  activeSink = sink;
};

export const recordUsage = (event: UsageEvent): Promise<void> => activeSink.recordUsage(event);
