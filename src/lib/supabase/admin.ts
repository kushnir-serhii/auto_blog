import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/env";
import type { Database } from "@/lib/supabase/database.types";

export type AdminSupabaseClient = SupabaseClient<Database>;

// Service-role client: bypasses RLS. Only for Trigger.dev tasks, webhooks and admin actions.
// Returns null when Supabase env or the service role key is not set; throws on invalid env.
export const createSupabaseAdminClient = (): AdminSupabaseClient | null => {
  const env = getSupabaseEnv();
  if (!env?.SUPABASE_SERVICE_ROLE_KEY) return null;

  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
};
