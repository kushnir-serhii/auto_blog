"use client";

import { useActionState, useEffect, useRef } from "react";
import type { RefObject } from "react";
import { useRouter } from "next/navigation";
import { CircleAlertIcon, Loader2Icon, MailCheckIcon } from "lucide-react";
import { sendMagicLink } from "@/features/auth/actions";
import type { MagicLinkResult } from "@/features/auth/magic-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LOGIN_PATH } from "@/lib/auth/redirects";

// `email` is what was typed, kept so the field survives React's form reset and the sent
// screen can name the address. The server action itself is unchanged.
type LoginFormState = (MagicLinkResult | { status: "idle" }) & { email: string };

const INITIAL_STATE: LoginFormState = { status: "idle", email: "" };

const ERROR_ID = "email-error";

const submit = async (_previous: LoginFormState, formData: FormData): Promise<LoginFormState> => {
  const typed = formData.get("email");
  const email = typeof typed === "string" ? typed.trim() : "";
  const result = await sendMagicLink(formData);
  return { ...result, email };
};

type LoginFormAttemptProps = {
  autoFocus: boolean;
  onReset: () => void;
};

export const LoginFormAttempt = ({ autoFocus, onReset }: LoginFormAttemptProps) => {
  const [state, formAction, isPending] = useActionState(submit, INITIAL_STATE);
  const router = useRouter();
  const sentHeadingRef = useRef<HTMLHeadingElement>(null);
  const isSent = state.status === "sent";
  // A stale error hides while the next attempt is in flight.
  const errorMessage = state.status === "error" && !isPending ? state.message : null;

  // The form (and the focused button) leaves the page once the link is sent: move focus to the
  // result, and drop an old `?error=` so its banner doesn't contradict "Check your email".
  useEffect(() => {
    if (!isSent) return;
    sentHeadingRef.current?.focus();
    if (window.location.search.includes("error=")) router.replace(LOGIN_PATH, { scroll: false });
  }, [isSent, router]);

  return (
    <div className="flex flex-col gap-4">
      {isSent ? null : (
        <form action={formAction} aria-busy={isPending} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="you@example.com"
              required
              autoFocus={autoFocus}
              defaultValue={state.email}
              aria-invalid={errorMessage ? true : undefined}
              aria-describedby={errorMessage ? ERROR_ID : undefined}
            />
          </div>
          {errorMessage ? (
            <p id={ERROR_ID} role="alert" className="flex items-start gap-2 text-sm text-destructive">
              <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>{errorMessage}</span>
            </p>
          ) : null}
          <Button type="submit" disabled={isPending} className="w-full">
            {isPending ? <Loader2Icon aria-hidden className="animate-spin" /> : null}
            {isPending ? "Sending link…" : "Send magic link"}
          </Button>
        </form>
      )}
      <div role="status" aria-live="polite">
        <StatusPanel state={state} headingRef={sentHeadingRef} onReset={onReset} />
      </div>
    </div>
  );
};

type StatusPanelProps = {
  state: LoginFormState;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onReset: () => void;
};

// Polite results. Errors are announced as alerts inside the form instead.
const StatusPanel = ({ state, headingRef, onReset }: StatusPanelProps) => {
  switch (state.status) {
    case "idle":
    case "error":
      return null;
    case "sent":
      return (
        <div className="flex flex-col items-center gap-4 text-center">
          <span
            aria-hidden
            className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground"
          >
            <MailCheckIcon className="size-6" />
          </span>
          <div className="w-full min-w-0 space-y-1">
            <h2 ref={headingRef} tabIndex={-1} className="font-heading text-lg font-semibold outline-none">
              Check your email
            </h2>
            <p className="text-sm text-muted-foreground">
              If <span className="font-medium break-all text-foreground">{state.email}</span> has an account, a
              sign-in link is on its way. Open it in this browser.
            </p>
          </div>
          <Button type="button" variant="outline" className="w-full" onClick={onReset}>
            Use a different email
          </Button>
        </div>
      );
    case "not_configured":
      return (
        <p className="text-sm text-muted-foreground">
          Sign-in isn&apos;t available: Supabase isn&apos;t configured.
        </p>
      );
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
};
