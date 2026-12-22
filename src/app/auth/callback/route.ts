import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { buildLoginErrorPath, getRequestOrigin, safeNextPath } from "@/lib/auth/redirects";
import type { LoginError } from "@/lib/auth/redirects";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Magic-link landing: `?code=` (PKCE, the default for @supabase/ssr) or `?token_hash=&type=`
// (custom email templates). On success the session cookie is set and the user goes to a
// relative `next`; anything else lands on /login with a fixed error code.

const otpTypeSchema = z.enum(["magiclink", "email", "signup", "invite", "recovery", "email_change"]);

// Stay on the host the browser used: NextRequest rewrites 127.0.0.1 to localhost in url / nextUrl,
// and the session cookie set for one host isn't sent to the other. Only relative paths are joined.
const redirectTo = (request: NextRequest, path: string) =>
  NextResponse.redirect(new URL(path, getRequestOrigin(request.headers) ?? request.url));

const fail = (request: NextRequest, error: LoginError) => redirectTo(request, buildLoginErrorPath(error));

export const GET = async (request: NextRequest) => {
  const params = request.nextUrl.searchParams;
  const next = safeNextPath(params.get("next"));

  const supabase = await createSupabaseServerClient();
  if (!supabase) return fail(request, "not_configured");

  const code = params.get("code");
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    return error ? fail(request, "link_invalid") : redirectTo(request, next);
  }

  const tokenHash = params.get("token_hash");
  const type = otpTypeSchema.safeParse(params.get("type"));
  if (tokenHash && type.success) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type.data });
    return error ? fail(request, "link_invalid") : redirectTo(request, next);
  }

  return fail(request, "link_invalid");
};
