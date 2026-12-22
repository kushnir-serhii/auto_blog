import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/lib/supabase/database.types";
import { usdToCoins } from "@/lib/usage/cost";
import type { UsageEvent, UsageSink } from "@/lib/usage/record-usage";

// Writes one `usage_events` row per event. The client must use the service role
// (usage_events has no insert grant for signed-in users).

type UsageEventInsert = Database["public"]["Tables"]["usage_events"]["Insert"];

export class UsageWriteError extends Error {
  readonly code: string | null;

  constructor(message: string, code: string | null) {
    super(`usage_events insert failed: ${message}`);
    this.name = "UsageWriteError";
    this.code = code;
  }
}

const usageRowSchema = z.object({
  jobId: z.uuid(),
  ownerId: z.uuid(),
  provider: z.string().min(1),
  model: z.string().min(1),
  // units must survive the trip into jsonb.
  units: z.json(),
  costUsd: z.number().finite().min(0),
});

// Validates the event (uuids, JSON-safe units, cost >= 0) and maps it to a row; throws ZodError.
export const toUsageEventRow = (event: UsageEvent): UsageEventInsert => {
  const valid = usageRowSchema.parse(event);
  return {
    job_id: valid.jobId,
    owner_id: valid.ownerId,
    provider: valid.provider,
    model: valid.model,
    units: valid.units,
    cost_usd: valid.costUsd,
    coins: usdToCoins(valid.costUsd),
  };
};

export class SupabaseUsageSink implements UsageSink {
  private readonly client: SupabaseClient<Database>;

  constructor(client: SupabaseClient<Database>) {
    this.client = client;
  }

  async recordUsage(event: UsageEvent): Promise<void> {
    const { error } = await this.client.from("usage_events").insert(toUsageEventRow(event));
    if (error) throw new UsageWriteError(error.message, error.code ?? null);
  }
}
