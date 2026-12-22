import { Suspense } from "react";
import type { ReactNode } from "react";
import { isSupabaseConfigured } from "@/lib/env";

type AccountBoundaryProps = {
  fallback: ReactNode;
  children: ReactNode;
};

// Account UI reads the session cookie, so it streams behind <Suspense> and the shell stays
// prerendered. Without Supabase env there is no account: nothing renders and the route stays static.
export const AccountBoundary = ({ fallback, children }: AccountBoundaryProps) => {
  if (!isSupabaseConfigured()) return null;
  return <Suspense fallback={fallback}>{children}</Suspense>;
};
