import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/current-user";
import { AFTER_SIGN_IN_PATH } from "@/lib/auth/redirects";

// Reads the session cookie (request-time): render only inside <Suspense>. Renders nothing.
export const RedirectIfSignedIn = async () => {
  const user = await getCurrentUser();
  if (user) redirect(AFTER_SIGN_IN_PATH);
  return null;
};
