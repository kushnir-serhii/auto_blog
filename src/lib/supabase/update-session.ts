import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getRequestOrigin } from "@/lib/auth/redirects";
import { getSupabaseEnv } from "@/lib/env";
import type { Database } from "@/lib/supabase/database.types";

type UpdateSessionOptions = {
  // When set, a request with no valid session is redirected (307) to this path.
  redirectSignedOutTo?: string;
};

// Refreshes the Supabase auth cookie for one request (called from src/proxy.ts).
// With no Supabase env it passes the request through untouched (never redirects); invalid env throws.
export const updateSession = async (
  request: NextRequest,
  options: UpdateSessionOptions = {},
): Promise<NextResponse> => {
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
  const { data, error } = await supabase.auth.getClaims();

  if (options.redirectSignedOutTo && (error || !data)) {
    const redirect = NextResponse.redirect(new URL(options.redirectSignedOutTo, getRequestOrigin(request.headers) ?? request.url));
    // Host header first: NextRequest rewrites 127.0.0.1 to localhost (a different cookie host).
    // Keep any cookie changes (e.g. a cleared stale session) and the no-cache headers.
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    for (const [key, value] of Object.entries(cacheHeaders)) redirect.headers.set(key, value);
    return redirect;
  }

  return response;
};
