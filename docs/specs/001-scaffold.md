# 001 — Scaffold: Next.js + Supabase + Trigger.dev

**Status:** done · **Depends on:** — · **Route(s):** `/`, `/design`

## Goal
The owner (and every later spec) gets an empty app that builds, lints, tests and runs locally with **no keys**, and already has the seams the pipeline needs: dashboard shell and tokens, Supabase clients, a Trigger.dev task setup, one client pattern with fixture mode + usage logging, and the UI check. Specs 002–006 (MVP core) only add features on top.

## Scope
- In: Next.js app at the repo root (pnpm, TS strict, ESLint, Vitest), Tailwind 4 + shadcn/ui + tokens + a dashboard shell placeholder, Supabase clients + `supabase/` folder, Trigger.dev v4 config + one example task, the service-client pattern (`src/lib/llm/` with fixture mode, `src/lib/usage/` interface), Playwright UI check, `.env.example`, `src/lib/env.ts`.
- Out: schema and auth (002), real scout logic (004), Telegram (005), any remote account, deploy or `trigger dev`.

## Data
None. `supabase/` initialized (config + empty migrations). Env vars listed in `.env.example`, all optional for local work.

## Slices

### [x] 1. Next.js app + tooling
- **Build:** `create-next-app` in a temp folder, then move into the root (keep `CLAUDE.md`, `README.md`, `docs/`, `.claude/`; merge `.gitignore`). App Router, TS, Tailwind, ESLint, `src/`, `@/` alias, pnpm. Latest stable Next / React / Tailwind 4 pinned at install; exact versions in the Log. Pin `packageManager`. Strict TS (+ `noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`). Scripts `dev`, `build`, `typecheck`, `lint`, `test` (Vitest, one sample test). `src/lib/env.ts`: zod-parsed, lazy getters per group (`supabase`, `anthropic`, `trigger`, `telegram`), each returns `null` when unset. `.gitignore` covers `.env*` (not `.env.example`), `.claude/settings.local.json`, `e2e/screenshots/`.
- **Files:** `package.json`, `tsconfig.json`, `eslint.config.mjs`, `next.config.ts`, `vitest.config.mts`, `src/app/**`, `src/lib/env.ts`, `.env.example`, `.gitignore`
- **Agent:** backend
- **Accept:**
  - [x] `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` green with no `.env.local`
  - [x] `CLAUDE.md`, `README.md`, `docs/`, `.claude/` untouched
  - [x] `env.ts` has a test: missing vars → `null`, invalid vars → clear error

### [x] 2. Tokens, shadcn, dashboard shell
- **Build:** `shadcn init`; tokens in `src/app/globals.css` (neutral palette + one accent, radius, fonts via `next/font`, tabular numbers); `cn()`; button, input, label, card, badge added. Light + dark (system preference + toggle, no flash). Dashboard shell: sidebar on desktop / bottom bar or sheet on mobile, nav placeholders `Topics`, `Drafts`, `Brands`, `Usage` (empty-state pages). `/design` page with tokens and primitives (noindex).
- **Files:** `src/app/globals.css`, `src/components/ui/*`, `src/components/layout/*`, `src/lib/utils.ts`, `src/app/(dashboard)/**`, `src/app/design/page.tsx`
- **Agent:** designer
- **Accept:**
  - [x] no raw colors outside `globals.css`
  - [x] shell and `/design` render at 375px and 1280px without horizontal scroll; touch targets ≥ 44px
  - [x] light and dark meet WCAG AA; theme toggle has no flash

### [x] 3. Supabase clients
- **Build:** `@supabase/ssr` clients `server.ts`, `client.ts`, `admin.ts` (`server-only`); session refresh in `src/proxy.ts` for dashboard routes; `supabase` CLI as devDependency; `supabase init`; `db:types` script generating `database.types.ts` from the local Supabase (Docker Desktop, data on disk D: `D:\Docker\DockerDesktopWSL`); generate once now from the empty schema. With empty env everything imports fine and pages render.
- **Files:** `src/lib/supabase/*`, `src/proxy.ts`, `supabase/config.toml`, `package.json`
- **Agent:** backend
- **Accept:**
  - [x] importing `admin.ts` from a client component fails the build
  - [x] build green and `/` renders with empty env
  - [x] no command run against a remote Supabase

### [x] 4. Trigger.dev + client pattern with usage logging
- **Build:** `@trigger.dev/sdk` v4, `trigger.config.ts` (dirs `src/trigger`), scripts `trigger:dev` / `trigger:deploy` (for the user only, never run by agents). `src/lib/llm/`: `models.ts` (Haiku / Sonnet ids), `client.ts` wrapping `@anthropic-ai/sdk` with timeout and **fixture mode** (no key → canned JSON from `fixtures/`), returning output + token usage. `src/lib/usage/`: `prices.ts` (from [coins-and-costs.md](../coins-and-costs.md)), `cost.ts` (usage → `cost_usd`), `record-usage.ts` interface with an in-memory sink until 002 adds the table. Example task `src/trigger/example/ping-llm.ts` that calls the LLM client and records usage.
- **Files:** `trigger.config.ts`, `src/trigger/**`, `src/lib/llm/**`, `src/lib/usage/**`, `package.json`
- **Agent:** backend
- **Accept:**
  - [x] `pnpm test` covers: fixture mode returns valid output with no key; cost math for Haiku and Sonnet matches the price table
  - [x] no network call in tests (Anthropic SDK never reached without a key)
  - [x] typecheck covers `src/trigger/**`; `trigger dev` / `deploy` not run

### [x] 5. Playwright UI check
- **Build:** `playwright.config.ts` + `e2e/ui-check.spec.ts`: starts `next dev` on port 3199, `SPEC` / `ROUTES` env, 375 / 1280 viewports, light + dark, Chromium only; fails on console / page errors, non-localhost requests and horizontal scroll; screenshots to `e2e/screenshots/<spec>/`.
- **Files:** `playwright.config.ts`, `e2e/ui-check.spec.ts`, `package.json`
- **Model:** haiku
- **Accept:**
  - [x] `SPEC=001 ROUTES=root,design,topics pnpm ui-check` passes and writes screenshots

## External needs
- None for local work. Accounts come with later specs (see [setup.md](../setup.md)).

## Open questions
- **Decided 2026-12-22:** dashboard UI is English; content languages stay per brand.
- **Decided 2026-12-22:** session refresh in `src/proxy.ts` (Next 16).
- **Decided 2026-12-22:** no in-memory demo driver; local Supabase (Docker) only. Docker data stays on disk D.
- **Decided 2026-12-22:** Vitest for unit tests; latest stable versions pinned at install.
- **Decided 2026-12-22:** light + dark themes; nav placeholders Topics, Drafts, Brands, Usage.
- **Decided 2026-12-22:** price table copies `docs/coins-and-costs.md`.
- **Decided 2026-12-22:** agents rewritten for auto_blog; real-estate references removed from the repo. First commit (docs + `.claude/` without `settings.local.json`) goes on `spec/001-scaffold`; `main` stays empty until the user merges.

- Theme toggle is light/dark only; once picked there is no way back to "follow system". Light / Dark / System control later? (Recommended: yes, small follow-up in 003.)
- Local Supabase ports: the default 54321/54322 clash with doc-spread's local Supabase when both run. Move this project to 553xx permanently? (Recommended: yes, and update the `.env.example` hint.)
- `supabase` CLI pinned at 2.98.2: 3.7.0 and 2.122.1 crash pnpm 10.28.2 with a heap OOM on Windows. Retry an upgrade later.
- Invalid Supabase env makes the proxy throw (500 on dashboard routes) so a misconfiguration is loud. Keep? (Recommended: yes.)
- `src/lib/supabase/admin.ts` imports `server-only`, which throws outside the Next server build; Trigger.dev tasks need the admin client from 002. (Recommended: in 002, split a task-side admin client without `server-only` that ESLint forbids importing from `src/app` / client code.)
- Prompt-cache tokens are not priced yet (`docs/coins-and-costs.md` has no cache rates). (Recommended: add cache read/write rates when prompt caching is first used, likely 004.)

## Log
| Date | Slice | Result | Notes / files |
| --- | --- | --- | --- |
| 2026-12-22 | 1 | done | next 16.5.3, react 19.3.1, typescript 5.9.3, tailwindcss 4.3.5, eslint 10.17.0, vitest 5.1.2, zod 4.6.7, pnpm 10.28.2. `vitest.config.mts` (ESM; Vite resolves `@/` from tsconfig, no plugin). `cacheComponents` + `partialPrefetching` kept from the template. No `next/font/google` yet (fonts in slice 2). `AGENTS.md` from `next dev` committed. Files: `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.json`, `eslint.config.mjs`, `next.config.ts`, `vitest.config.mts`, `src/app/*`, `src/lib/env.ts` (+ test), `.env.example`, `.gitignore` |
| 2026-12-22 | 2 | done | Geist Sans/Mono (`geist` 1.10.0, local font files, no build network). Accent calm teal (oklch hue 195). shadcn 4.24.1 (`radix` base, `nova` preset), `cn` 0.5.2 (shadcn-ui/cn, replaces clsx + tailwind-merge), radix-ui 1.9.1, cva 0.7.1, lucide-react 1.95.0, tw-animate-css 1.5.0. shadcn button/input sizes raised to 44px. Sidebar on desktop, bottom bar on mobile; `/` → `/topics`; theme via head script + `auto-blog-theme` localStorage. AA ratios all ≥ 4.5 text / ≥ 3 UI (lowest: input border 3.47 dark). Fix: `tsconfig` excludes `.next/dev/types/validator.ts` (Next writes unused imports that break `noUnusedLocals`; `next dev` re-adds the include). Files: `components.json`, `globals.css`, `layout.tsx`, `(dashboard)/**`, `design/page.tsx`, `components/layout/*`, `components/ui/*`, `components/empty-state.tsx`, `lib/theme.ts`, `lib/utils.ts`, `tsconfig.json` |
| 2026-12-22 | 3 | done | @supabase/supabase-js 2.121.0, @supabase/ssr 0.12.7, server-only 0.0.1, supabase CLI 2.98.2 (dev; `onlyBuiltDependencies: supabase` in `pnpm-workspace.yaml` for its binary download). Async factories return null with empty env; server client checks env before `cookies()` so routes stay static. `src/proxy.ts` (matcher: dashboard routes) → `update-session.ts`. Types generated from the local empty schema (ports moved to 553xx for one run because doc-spread held the defaults). Leak test: `'server-only' cannot be imported from a Client Component module`. curl: `/` 307 → `/topics` 200; all routes static. Files: `src/lib/supabase/*`, `src/proxy.ts`, `supabase/*`, `package.json`, `pnpm-workspace.yaml`, `.gitignore`, `eslint.config.mjs` |
| 2026-12-22 | 4 | done | @trigger.dev/sdk 4.9.10, @anthropic-ai/sdk 1.24.0; CLI via `pnpm dlx trigger.dev@4.9.10` (scripts `trigger:dev` / `trigger:deploy`, never run). `trigger.config.ts` (dirs `src/trigger`, 3 retries, maxDuration 300). `callLlm` (lazy SDK, 60 s timeout, JSON-schema output + zod, `LlmOutputError`), fixture registry, `runLlmWithUsage` (one usage event per call), `prices.ts` / `cost.ts` / `record-usage.ts` (in-memory sink, `setUsageSink` for 002), task `example-ping-llm`. 31 tests; SDK mocked, never constructed without a key. `.gitignore` + `.trigger/`. Files: `trigger.config.ts`, `src/trigger/**`, `src/lib/llm/**`, `src/lib/usage/**`, `package.json`, `.gitignore` |
| 2026-12-22 | 5 | done | @playwright/test 1.66.1 (Chromium only). `playwright.config.ts` (next dev :3199), `e2e/ui-check.spec.ts` (375/1280 × light/dark; fails on console/page errors, non-localhost requests, horizontal scroll, wrong theme). `ui-check` script; `.gitignore` + ESLint ignores for reports. |
| 2026-12-22 | UI check | 24/24 passed | root, design, topics, drafts, brands, usage × mobile/desktop × light/dark; screenshots reviewed. Fix: Next dev indicator covered the bottom nav and sidebar footer → `devIndicators: false`; `/` → `/topics` moved from a page `redirect()` to `next.config` `redirects` (no `NEXT_REDIRECT` noise in the dev log). Closes slice 2's 375px criterion. Spec done. |
