"use client";

import { useActionState } from "react";
import { sendMagicLink } from "@/features/auth/actions";
import type { MagicLinkResult } from "@/features/auth/magic-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type LoginFormState = MagicLinkResult | { status: "idle" };

const INITIAL_STATE: LoginFormState = { status: "idle" };

const submit = async (_previous: LoginFormState, formData: FormData): Promise<LoginFormState> =>
  sendMagicLink(formData);

const StatusMessage = ({ state }: { state: LoginFormState }) => {
  switch (state.status) {
    case "idle":
      return null;
    case "sent":
      return <p role="status">Check your email for the sign-in link.</p>;
    case "error":
      return <p role="alert">{state.message}</p>;
    case "not_configured":
      return <p role="status">Supabase not configured — sign-in is unavailable.</p>;
    default: {
      const unreachable: never = state;
      return unreachable;
    }
  }
};

// Minimal magic-link form; slice 3 designs the states.
export const LoginForm = () => {
  const [state, formAction, isPending] = useActionState(submit, INITIAL_STATE);

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <Label htmlFor="email">Email</Label>
      <Input id="email" name="email" type="email" autoComplete="email" required />
      <Button type="submit" disabled={isPending}>
        {isPending ? "Sending…" : "Send magic link"}
      </Button>
      <StatusMessage state={state} />
    </form>
  );
};
