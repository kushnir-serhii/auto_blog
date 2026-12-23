// One `usage_events` row per paid call. The active sink is the in-memory one by default (tests,
// fixture runs without Supabase); `configureUsageSink` swaps in the Supabase sink when the service
// env is set. Coins are derived from costUsd by the sink (`usdToCoins`).

// `supabase` = Edge Functions on the free tier (gte-small embeddings), logged with cost 0.
export type UsageProvider = "anthropic" | "voyage" | "supabase" | "fal" | "veo";

export type UsageUnits = {
  inputTokens?: number;
  outputTokens?: number;
  webSearches?: number;
  mode: "live" | "fixture";
  [key: string]: unknown;
};

export type UsageEvent = {
  jobId: string;
  // Owner of the job; denormalised onto usage_events for RLS and the Usage page.
  ownerId: string;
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
