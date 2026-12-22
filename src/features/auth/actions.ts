"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AFTER_SIGN_IN_PATH, LOGIN_PATH, buildAuthCallbackUrl, getRequestOrigin } from "@/lib/auth/redirects";
import { SEND_FAILED_MESSAGE, magicLinkFormSchema, toMagicLinkResult } from "@/features/auth/magic-link";
import type { MagicLinkResult } from "@/features/auth/magic-link";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Sends an email magic link to an existing user (sign-up is off). Unknown emails also get
// `sent`, so the form never reveals who has an account.
export const sendMagicLink = async (formData: FormData): Promise<MagicLinkResult> => {
  const parsed = magicLinkFormSchema.safeParse({ email: formData.get("email") ?? "" });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Enter a valid email address." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { status: "not_configured" };

  const origin = getRequestOrigin(await headers());
  if (!origin) return { status: "error", message: SEND_FAILED_MESSAGE };

  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: buildAuthCallbackUrl(origin, AFTER_SIGN_IN_PATH),
    },
  });
  return toMagicLinkResult(error);
};

// Ends this browser's session (other devices stay signed in) and returns to /login.
export const signOut = async (): Promise<void> => {
  const supabase = await createSupabaseServerClient();
  if (supabase) await supabase.auth.signOut({ scope: "local" });
  redirect(LOGIN_PATH);
};
