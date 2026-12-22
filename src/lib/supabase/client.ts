import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "@/lib/env";
import type { Database } from "@/lib/supabase/database.types";

export type BrowserSupabaseClient = SupabaseClient<Database>;

// Anon-key client for Client Components. Returns null when Supabase env is not set;
// throws on invalid env. Only NEXT_PUBLIC_* values reach the browser bundle.
export const createSupabaseBrowserClient = (): BrowserSupabaseClient | null => {
  const env = getSupabaseEnv();
  if (!env) return null;

  return createBrowserClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
};
