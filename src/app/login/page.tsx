import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRightIcon } from "lucide-react";
import { BrandMark } from "@/components/layout/brand-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginErrorMessage } from "@/features/auth/login-error-message";
import { LoginForm } from "@/features/auth/login-form";
import { RedirectIfSignedIn } from "@/features/auth/redirect-if-signed-in";
import { SupabaseNotConfiguredNotice } from "@/features/auth/supabase-not-configured-notice";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Sign in" };

type LoginPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// The card and form prerender; the signed-in redirect and the callback error read the request,
// so they stream in behind their own boundaries.
const LoginPage = ({ searchParams }: LoginPageProps) => {
  const configured = isSupabaseConfigured();

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 bg-muted/50 px-4 py-10 dark:bg-background">
      {configured ? (
        <Suspense fallback={null}>
          <RedirectIfSignedIn />
        </Suspense>
      ) : null}
      <BrandMark linked={false} />
      <Card className="w-full max-w-sm [--card-spacing:--spacing(6)]">
        <CardHeader>
          <CardTitle>
            <h1 className="font-heading text-xl font-semibold tracking-tight">Sign in to Auto blog</h1>
          </CardTitle>
          <CardDescription>We&apos;ll email you a sign-in link. No password needed.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Suspense fallback={null}>
            <LoginErrorMessage searchParams={searchParams} />
          </Suspense>
          {configured ? (
            <LoginForm />
          ) : (
            <>
              <SupabaseNotConfiguredNotice />
              <Button asChild variant="outline" className="w-full">
                <Link href="/topics">
                  Open the dashboard
                  <ArrowRightIcon aria-hidden data-icon="inline-end" />
                </Link>
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
};

export default LoginPage;
