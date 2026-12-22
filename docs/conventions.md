# Conventions

Every slice is checked against these rules. If a rule gets in the way, raise it in the spec's open questions instead of breaking it quietly.

## Stack (don't add libraries without asking)
Next.js (App Router) on Vercel · React · TypeScript (strict) · Tailwind 4 · shadcn/ui (Radix) · lucide-react · zod · `@supabase/supabase-js` + `@supabase/ssr` · `@trigger.dev/sdk` (v4) · `@anthropic-ai/sdk` · `@fal-ai/client` (later) · `octokit` (later) · Vitest (unit tests) · Playwright (UI check only). Versions are fixed in spec 001's log.

## Files and folders
**Every file and folder name is `kebab-case`.** Next.js reserved files keep their names (`page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `not-found.tsx`, `route.ts`).

| What | Where |
| --- | --- |
| Dashboard route | `src/app/(dashboard)/<group>/page.tsx` |
| API / webhooks | `src/app/api/<name>/route.ts` (e.g. `api/telegram/webhook`) |
| Server actions | `src/features/<domain>/actions.ts` (`'use server'`) |
| Feature component | `src/features/<domain>/<component>.tsx` |
| Shared UI | `src/components/`, `src/components/layout/` |
| shadcn primitive | `src/components/ui/<name>.tsx` (CLI output; only sizes / focus changed for 44px targets and AA) |
| Trigger.dev tasks | `src/trigger/<pipeline>/<task>.ts` (one task per file) |
| Pipeline logic (pure, testable) | `src/features/<domain>/` — tasks only orchestrate |
| External client | `src/lib/<service>/` (`llm`, `telegram`, `fal`, `github`, `instagram`, `sources`) + `fixtures/` |
| Cost tracking | `src/lib/usage/` (cost, `usdToCoins`, usage sinks), `src/lib/db/coins.ts` (ledger: grant / hold / charge / release via SQL functions) |
| Data access | `src/lib/db/<domain>.ts` — the only DB entry point for features, routes and tasks |
| Supabase clients | `src/lib/supabase/server.ts`, `client.ts`, `admin.ts` (`server-only`, app code), `service.ts` (no `server-only`; Trigger.dev tasks and scripts only, lint-blocked in app code) |
| DB types | `src/lib/supabase/database.types.ts` (generated, never hand-edited) |
| Migrations | `supabase/migrations/<timestamp>_<name>.sql` |
| Tests | next to the code: `<file>.test.ts`; one test file per feature batch |

- The file name is the kebab-case form of its main export. One exported component per file.
- Our components are arrow functions with named exports; pages and layouts use default exports.
- Identifiers: components and types `PascalCase`; variables, functions, hooks `camelCase`; constants `UPPER_SNAKE_CASE`.
- Import through the `@/` alias.

## TypeScript
- No `any`. Use `unknown` and narrow with zod at every boundary: LLM output, source feeds (RSS, Reddit JSON), Telegram updates, form input, route handler bodies, task payloads.
- `import type` for type-only imports. No `enum` / `namespace`: `as const` arrays plus a derived union.
- DB row types come from `database.types.ts`; derive with `Pick` / `Omit`.
- State as discriminated unions. Exhaustive `switch` ends with a `never` check.
- No `as` casts without a comment saying why.

## Next.js
- Server Components by default; `'use client'` only at the leaves that need it.
- Mutations go through server actions or route handlers, validated with zod.
- Filters, sort, pagination and tabs live in the URL.
- Data routes have `loading.tsx` and `error.tsx`.
- Env is read lazily (inside functions) through `src/lib/env.ts`; the build never needs keys.

## Data (Supabase)
- Every table has `owner_id` (or reaches it through `brand_id`) and RLS in the migration that creates it: users see their own rows, `admin` / `super_admin` see all.
- `admin.ts` (service role) is used only by tasks, webhooks and admin actions; it imports `server-only`.
- `coin_ledger` is append-only: no UPDATE / DELETE for anyone (revoked + trigger) and no direct INSERT; rows are written only by `coin_grant` / `coin_hold` / `coin_charge` / `coin_release`. Balance = `coin_balances` view.
- `usage_events.cost_usd` is the real provider cost, computed from the API's reported usage and the price table in `src/lib/usage/prices.ts` (kept in step with [coins-and-costs.md](coins-and-costs.md)).

## Integrations and jobs
- One client per service in `src/lib/<service>/`: typed, zod-validated, with a timeout and a **fixture mode** when the key is empty (fixtures in `src/lib/<service>/fixtures/`).
- Every paid call goes through a wrapper that writes a `usage_events` row (provider, model, units, cost) linked to the `jobs` row. No direct SDK calls from features.
- Model choice per task lives in one constant file (`src/lib/llm/models.ts`): Haiku for scout, scoring and captions; Sonnet for research and articles. LLM output is structured JSON, validated with zod.
- Trigger.dev tasks are idempotent (idempotency key = job id), retried, and update `jobs.status`.
- Publishers (GitHub commit, IG Graph API) run only for a `drafts` row in `approved` status, checked inside the task.
- Telegram webhook (later, spec 005) checks the `X-Telegram-Bot-Api-Secret-Token` header; callback data is `<action>:<id>` and validated.
- Never log secrets, tokens or full prompts with personal data.

## Content
- Calmisu (wellness / anxiety): prompts forbid medical claims and diagnoses; every draft needs human approval.
- AI-generated media is labeled (`is_ai_generated=true` on Instagram).

## Styling
- Only Tailwind utilities from the tokens in `src/app/globals.css`. No raw colors, px values or inline styles; new tokens go there first.
- `cn()` from `@/lib/utils`, `cva` for variants. Mobile-first (the owner checks drafts on a phone).

## Accessibility
- WCAG 2.1 AA contrast, visible focus, labels on all inputs, touch targets ≥ 44px, `aria-label` on icon-only buttons, results announced (`role="status"` / `role="alert"`).

## States (every screen)
Loading (skeleton) · empty (explanation + next action) · error (message + retry) · long values (truncate or wrap) · many items (pagination).
