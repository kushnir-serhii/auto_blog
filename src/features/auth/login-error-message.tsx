import { LOGIN_ERRORS } from "@/lib/auth/redirects";
import type { LoginError } from "@/lib/auth/redirects";

const MESSAGES = {
  link_invalid: "That sign-in link is invalid or has expired. Request a new one.",
  not_configured: "Supabase not configured — sign-in is unavailable.",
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
  return <p role="alert">{MESSAGES[error]}</p>;
};
