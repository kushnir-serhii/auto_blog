import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "@/lib/env";
import type { Database } from "@/lib/supabase/database.types";

export type ServerSupabaseClient = SupabaseClient<Database>;

// Anon-key client bound to the request cookies, for Server Components and server actions.
// Returns null when Supabase env is not set (callers show "not configured"); throws on invalid env.
// Env is checked before cookies() so an unconfigured app never opts a route into dynamic rendering.
export const createSupabaseServerClient = async (): Promise<ServerSupabaseClient | null> => {
  const env = getSupabaseEnv();
  if (!env) return null;

  const cookieStore = await cookies();

  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components can't write cookies; src/proxy.ts refreshes the session instead.
        }
      },
    },
  });
};
