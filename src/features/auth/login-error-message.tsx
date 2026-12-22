import { CircleAlertIcon } from "lucide-react";
import { LOGIN_ERRORS } from "@/lib/auth/redirects";
import type { LoginError } from "@/lib/auth/redirects";

const MESSAGES = {
  link_invalid: "That sign-in link has expired or was already used. Request a new one below.",
  not_configured: "Sign-in isn't available: Supabase isn't configured.",
} as const satisfies Record<LoginError, string>;

const isLoginError = (value: unknown): value is LoginError =>
  typeof value === "string" && (LOGIN_ERRORS as readonly string[]).includes(value);

type LoginErrorMessageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Shows the callback's `?error=` code as fixed copy (never echoes the query). Request-time:
// render inside <Suspense>.
export const LoginErrorMessage = async ({ searchParams }: LoginErrorMessageProps) => {
  const { error } = await searchParams;
  if (!isLoginError(error)) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm dark:bg-destructive/10"
    >
      <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-destructive" />
      <p>{MESSAGES[error]}</p>
    </div>
  );
};
