import { createSupabaseServiceClient } from "@/lib/supabase/service";
import type { ServiceSupabaseClient } from "@/lib/supabase/service";
import { getMemoryUsageSink, setUsageSink } from "@/lib/usage/record-usage";
import type { UsageSink } from "@/lib/usage/record-usage";
import { SupabaseUsageSink } from "@/lib/usage/supabase-usage-sink";

export type ConfiguredUsageSink =
  | { kind: "supabase"; sink: UsageSink; client: ServiceSupabaseClient }
  | { kind: "memory"; sink: UsageSink; client: null };

// Picks where usage events go for this process: `usage_events` through the service client when
// the Supabase service env is set, the in-memory sink otherwise. Sets it as the active sink.
// Pass a client to reuse one already created by the caller (null forces the memory sink).
export const configureUsageSink = (
  client: ServiceSupabaseClient | null = createSupabaseServiceClient(),
): ConfiguredUsageSink => {
  const configured: ConfiguredUsageSink = client
    ? { kind: "supabase", sink: new SupabaseUsageSink(client), client }
    : { kind: "memory", sink: getMemoryUsageSink(), client: null };
  setUsageSink(configured.sink);
  return configured;
};
