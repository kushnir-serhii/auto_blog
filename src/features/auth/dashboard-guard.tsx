import { Suspense } from "react";
import type { ReactNode } from "react";
import { DashboardContentSkeleton } from "@/features/auth/dashboard-content-skeleton";
import { SignedInGate } from "@/features/auth/signed-in-gate";
import { SupabaseNotConfiguredNotice } from "@/features/auth/supabase-not-configured-notice";
import { isSupabaseConfigured } from "@/lib/env";

type DashboardGuardProps = {
  children: ReactNode;
};

// Without Supabase env: notice + content, fully prerendered, no redirect.
// With env: the content waits for the session check behind <Suspense> (the shell stays static).
// The env is read when the route renders, so with cacheComponents it is fixed at build time.
export const DashboardGuard = ({ children }: DashboardGuardProps) => {
  if (!isSupabaseConfigured()) {
    return (
      <>
        <SupabaseNotConfiguredNotice />
        {children}
      </>
    );
  }

  return (
    <Suspense fallback={<DashboardContentSkeleton />}>
      <SignedInGate>{children}</SignedInGate>
    </Suspense>
  );
};
