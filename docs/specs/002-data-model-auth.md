# 002 — Data model + auth

**Status:** ready · **Depends on:** 001 · **Route(s):** `/login`, `/auth/callback`, `/usage`, dashboard routes

## Goal
The owner can sign in to the dashboard and every later spec has real tables to write to. All tables from [data-model.md](../data-model.md) exist locally with RLS, so the app is multi-tenant ready from day one while only the owner (`super_admin`) uses it. Paid calls stop going to memory: every LLM call writes a `usage_events` row tied to a `jobs` row, coins move only through append-only `coin_ledger` functions, and the Usage page shows the real numbers. Specs 003 (brands UI), 004 (scout job) and 005 (Telegram) build on this.

## Scope
- In: local Supabase on its own ports; migrations for every table in data-model.md + RLS + role helpers; profile created on sign-up; email magic-link sign-in, callback, sign-out, dashboard guard; owner promotion script; local seed with the two brands; task-side admin client; jobs helpers; Supabase usage sink; coin ledger functions (hold / charge / release, `super_admin` skips the balance check); Usage page on real data; RLS tests on the local DB.
- Out: brand editing UI (003), scout job and embeddings (004), Telegram linking (005), Stripe and admin panel (010), any remote Supabase project (the owner creates it; steps go into setup.md).

## Data
- Migrations in `supabase/migrations/`: enums, `profiles` (+ trigger on `auth.users`), `brands`, `brand_modules`, `scout_schedules`, `topics`, `drafts`, `telegram_links`, `jobs`, `usage_events`, `coin_ledger` (append-only) + `coin_balances` view, helper functions `current_role()`, `is_admin()`, coin functions.
- `supabase/seed.sql` for local only: the two brands for the owner (after `db:owner`).
- No new env vars (Supabase vars exist since 001).

## Slices

### [ ] 1. Own ports + identity and content schema
- **Build:** move local Supabase to 553xx ports (api 55321, db 55322, studio 55323, mailpit 55324, …) and update `.env.example` / setup.md hint. Migration `..._core_schema.sql`: enums from data-model.md; `profiles` with trigger creating a `user` profile on `auth.users` insert; `current_role()` / `is_admin()` (`security definer`, stable); `create extension vector`; `brands`, `brand_modules`, `scout_schedules`, `topics` (no `embedding` column yet — 004 adds it with the provider), `drafts`, `telegram_links` as data-model.md (adjustments recorded there), with `owner_id` / `brand_id` and indexes on foreign keys. RLS on every table: owner sees and writes own rows (through `brand_id` → `brands.owner_id`), `admin` / `super_admin` read all; users can't change their own `role`. Regenerate types. RLS test harness: Vitest suite that creates two users on the local DB and checks isolation; skipped (not failed) when the local DB isn't reachable.
- **Files:** `supabase/config.toml`, `supabase/migrations/*`, `src/lib/supabase/database.types.ts`, `src/lib/db/rls.test.ts` (+ test helpers), `.env.example`, `vitest.config.mts` (if needed)
- **Agent:** backend
- **Accept:**
  - [ ] `supabase db reset` applies cleanly; every table has RLS enabled (checked by a test querying `pg_tables.rowsecurity`)
  - [ ] user A can't read or write user B's brand, topic or draft; an admin can read both; a user can't raise their own role
  - [ ] `pnpm test` passes with Docker stopped (RLS suite skipped) and with the local DB running (suite runs)

### [ ] 2. Auth: sign-in flow, guard, owner script
- **Build:** email magic link (Supabase OTP) — server action sends the link, `src/app/auth/callback/route.ts` exchanges the code, sign-out action. `src/lib/auth/`: `getCurrentUser()`, `requireUser()`, `requireRole(role)` (server only). Dashboard layout: with Supabase configured and no session → redirect to `/login`; with Supabase not configured → render with a "Supabase not configured" notice (so dev and the UI check work without keys). Public sign-up off in `config.toml` (owner is invited / created by the script). `pnpm db:owner <email>` (local only): creates the user if missing and sets `super_admin`. Seed: Calmisu and freelancer IG brands for that owner, with placeholder niche / voice prompts and all modules off.
- **Files:** `src/lib/auth/*`, `src/features/auth/actions.ts`, `src/app/auth/callback/route.ts`, `src/app/(dashboard)/layout.tsx`, `scripts/db-owner.ts`, `supabase/seed.sql`, `supabase/config.toml`, `package.json`
- **Agent:** backend
- **Accept:**
  - [ ] with the local DB: magic link from Mailpit signs the owner in; `/topics` without a session redirects to `/login`; sign-out works
  - [ ] `requireRole` rejects a `user` for an admin-only check (unit test)
  - [ ] without Supabase env all dashboard routes still render (UI check stays green)

### [ ] 3. Sign-in page + account menu
- **Build:** `/login` page: email field, "Send magic link" button, states: idle, sending, sent ("Check your email"), error with retry, "Supabase not configured" notice. Shell gets the signed-in email + sign-out (sidebar footer on desktop, header menu on mobile); hidden when not configured.
- **Files:** `src/app/login/page.tsx`, `src/features/auth/*`, `src/components/layout/*`
- **Agent:** designer
- **Accept:**
  - [ ] every state designed; label on the input; result announced (`role="status"` / `role="alert"`)
  - [ ] 375px and 1280px, light and dark, no horizontal scroll

### [ ] 4. Jobs, usage and coin ledger
- **Build:** migration `..._jobs_usage_ledger.sql`: `jobs`, `usage_events`, `coin_ledger` (no UPDATE / DELETE for anyone: revoke + RLS), `coin_balances` view (`security_invoker`), functions `coin_hold(owner, coins, job)`, `coin_charge(job, coins)`, `coin_release(job)` (one transaction each; `hold` checks balance unless the owner is `super_admin`; insufficient balance raises a typed error). RLS: owners read their own jobs / usage / ledger, admins read all; inserts only from the service role. Task-side admin client `src/lib/supabase/service.ts` without `server-only` (for Trigger.dev), with an ESLint rule forbidding it in `src/app/**` and client components. `src/lib/db/jobs.ts` (`createJob`, `setJobStatus`), `src/lib/usage/supabase-usage-sink.ts` (writes `usage_events`); the example task creates a job and uses the Supabase sink when env is set, the memory sink otherwise. Regenerate types.
- **Files:** `supabase/migrations/*`, `src/lib/supabase/service.ts`, `src/lib/db/jobs.ts`, `src/lib/db/coins.ts`, `src/lib/usage/supabase-usage-sink.ts`, `src/trigger/example/ping-llm.ts`, `eslint.config.mjs`, tests
- **Agent:** backend
- **Accept:**
  - [ ] local DB test: hold → charge → release leaves the right balance; hold over balance fails for `user`, passes for `super_admin`; UPDATE / DELETE on `coin_ledger` fail even with the service role
  - [ ] one LLM call through `runLlmWithUsage` writes exactly one `usage_events` row linked to its job (local DB test)
  - [ ] importing `service.ts` from `src/app/**` fails lint

### [ ] 5. Usage page on real data
- **Build:** `/usage` reads the signed-in owner's coin balance and last usage events (provider, model, units, cost USD, coins, date) through `src/lib/db/usage.ts`; month totals (USD, coins). States: loading skeleton, empty, error with retry, not configured, many rows (pagination in the URL).
- **Files:** `src/app/(dashboard)/usage/*`, `src/features/usage/*`, `src/lib/db/usage.ts`
- **Agent:** designer (data function by backend if needed)
- **Accept:**
  - [ ] with the local DB and a fixture ping run, the row and totals show; numbers `tabular-nums`, costs with units
  - [ ] all states designed; 375px and 1280px, light and dark

## External needs
- None for local work. Later the owner creates the Supabase project, applies the migrations, sets auth redirect URLs and runs the owner promotion SQL (steps go into [setup.md](../setup.md)).

## Open questions
- **Decided 2026-12-22:** email magic link now; Google later with SaaS.
- **Decided 2026-12-22:** public sign-up off; owner created by `pnpm db:owner` locally and an SQL snippet in production.
- **Decided 2026-12-22:** `topics.embedding` is added in 004 with the embedding provider; 002 only enables the `vector` extension.
- **Decided 2026-12-22:** local Supabase moves to 553xx ports (slice 1).
- **Decided 2026-12-22:** without Supabase env the dashboard renders with a "not configured" notice, no redirect.
- **Decided 2026-12-22:** seed Calmisu and freelancer IG with placeholder prompts; real prompts in 003.
- **Decided 2026-12-22:** DB tests run on the local Supabase and are skipped when it isn't reachable.
- **Decided 2026-12-22:** task-side admin client without `server-only`, kept out of app code by ESLint.

## Log
| Date | Slice | Result | Notes / files |
| --- | --- | --- | --- |
