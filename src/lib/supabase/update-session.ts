import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSupabaseEnv } from "@/lib/env";
import type { Database } from "@/lib/supabase/database.types";

// Refreshes the Supabase auth cookie for one request (called from src/proxy.ts).
// With no Supabase env it passes the request through untouched; invalid env throws.
export const updateSession = async (request: NextRequest): Promise<NextResponse> => {
  const env = getSupabaseEnv();
  if (!env) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  // Cache headers arrive only with the first cookie write; keep them for every rebuilt response.
  const cacheHeaders: Record<string, string> = {};

  const supabase = createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        Object.assign(cacheHeaders, headers);
        for (const [key, value] of Object.entries(cacheHeaders)) {
          response.headers.set(key, value);
        }
      },
    },
  });

  // Must run before the response is returned so a refreshed token is written to it.
  await supabase.auth.getClaims();

  return response;
};
