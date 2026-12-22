import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { LOGIN_PATH } from "@/lib/auth/redirects";

type SignedInGateProps = {
  children: ReactNode;
};

// Reads the session cookie (request-time): render only inside <Suspense>.
// No session → /login. src/proxy.ts already redirects with a 307; this is the second check.
export const SignedInGate = async ({ children }: SignedInGateProps) => {
  const user = await getCurrentUser();
  if (!user) redirect(LOGIN_PATH);
  return children;
};
