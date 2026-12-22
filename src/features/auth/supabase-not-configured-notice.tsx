// Plain notice for running without Supabase env (dev, UI check). Slice 3 restyles it.
export const SupabaseNotConfiguredNotice = () => (
  <p role="status" className="rounded-lg border border-border px-4 py-3 text-sm text-muted-foreground">
    Supabase not configured — running without a database.
  </p>
);
