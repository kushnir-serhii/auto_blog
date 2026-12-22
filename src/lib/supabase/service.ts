import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/env";
import type { Database } from "@/lib/supabase/database.types";

export type ServiceSupabaseClient = SupabaseClient<Database>;

// Service-role client for Trigger.dev tasks and scripts: bypasses RLS. No `server-only` import,
// because tasks run outside the Next.js react-server build where that package resolves.
// Kept out of app code by ESLint (`no-restricted-imports` in src/app, src/components, src/features);
// server actions and route handlers use the `server-only` twin in ./admin.ts.
// Returns null when Supabase env or the service role key is not set; throws on invalid env.
export const createSupabaseServiceClient = (): ServiceSupabaseClient | null => {
  const env = getSupabaseEnv();
  if (!env?.SUPABASE_SERVICE_ROLE_KEY) return null;

  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
};
