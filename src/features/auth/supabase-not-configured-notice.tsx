import { InfoIcon } from "lucide-react";
import type { ReactNode } from "react";

type SupabaseNotConfiguredNoticeProps = {
  children?: ReactNode;
};

// Calm info banner for running without Supabase env (local dev, UI check). Not an error.
export const SupabaseNotConfiguredNotice = ({ children }: SupabaseNotConfiguredNoticeProps) => (
  <div
    role="status"
    className="flex items-start gap-3 rounded-lg border border-accent bg-accent/60 px-4 py-3 text-sm text-accent-foreground"
  >
    <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
    <div className="min-w-0 space-y-1">
      <p>
        <span className="font-medium">Supabase not configured.</span> Local dev runs without a database, so
        sign-in is off.
      </p>
      {children}
    </div>
  </div>
);
