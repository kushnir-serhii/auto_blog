import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/update-session";

export const proxy = (request: NextRequest) => updateSession(request);

// Dashboard routes only: never /_next, static files, /design or /api.
export const config = {
  matcher: ["/topics/:path*", "/drafts/:path*", "/brands/:path*", "/usage/:path*"],
};
