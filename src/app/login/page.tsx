import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginErrorMessage } from "@/features/auth/login-error-message";
import { LoginForm } from "@/features/auth/login-form";
import { RedirectIfSignedIn } from "@/features/auth/redirect-if-signed-in";
import { SupabaseNotConfiguredNotice } from "@/features/auth/supabase-not-configured-notice";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Sign in" };

type LoginPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Minimal sign-in page (slice 3 designs it). The form prerenders; the signed-in redirect and
// the callback error read the request, so they stream in behind their own boundaries.
const LoginPage = ({ searchParams }: LoginPageProps) => {
  const configured = isSupabaseConfigured();

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-10">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Sign in</h1>
      {configured ? (
        <Suspense fallback={null}>
          <RedirectIfSignedIn />
        </Suspense>
      ) : (
        <SupabaseNotConfiguredNotice />
      )}
      <Suspense fallback={null}>
        <LoginErrorMessage searchParams={searchParams} />
      </Suspense>
      <LoginForm />
    </main>
  );
};

export default LoginPage;
