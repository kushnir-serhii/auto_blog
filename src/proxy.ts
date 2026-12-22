import type { NextRequest } from "next/server";
import { LOGIN_PATH } from "@/lib/auth/redirects";
import { updateSession } from "@/lib/supabase/update-session";

// Refreshes the session and sends signed-out visitors to /login with a real 307 (before any
// streaming starts). Without Supabase env it passes through: the dashboard shows a notice instead.
// The dashboard layout re-checks the session, so this is not the only guard.
export const proxy = (request: NextRequest) => updateSession(request, { redirectSignedOutTo: LOGIN_PATH });

// Dashboard routes only: never /_next, static files, /design, /login, /auth or /api.
export const config = {
  matcher: ["/topics/:path*", "/drafts/:path*", "/brands/:path*", "/usage/:path*"],
};
