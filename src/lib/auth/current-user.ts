import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { assertRole } from "@/lib/auth/roles";
import type { AppRole } from "@/lib/auth/roles";
import { LOGIN_PATH } from "@/lib/auth/redirects";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  email: string | null;
  role: AppRole;
};

// Signed-in user with their profile role, or null (no session, or Supabase not configured).
// Reads the auth cookie, so callers render at request time (behind <Suspense> with cacheComponents).
// Deduplicated per request by React `cache`.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  // getClaims verifies the JWT (signature + expiry); a missing or invalid session gives no claims.
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) return null;
  const { sub, email } = data.claims;

  // RLS: a user reads their own profile row.
  const profile = await supabase.from("profiles").select("role").eq("id", sub).maybeSingle();
  if (profile.error || !profile.data) return null;

  return { id: sub, email: typeof email === "string" ? email : null, role: profile.data.role };
});

// The signed-in user, or a redirect to /login.
export const requireUser = async (): Promise<CurrentUser> => {
  const user = await getCurrentUser();
  if (!user) redirect(LOGIN_PATH);
  return user;
};

// The signed-in user when their role ranks at least `role` (super_admin > admin > user).
// No session → redirect to /login; a lower role → throws InsufficientRoleError.
export const requireRole = async (role: AppRole): Promise<CurrentUser> => {
  const user = await requireUser();
  assertRole(user.role, role);
  return user;
};
