# 003 — Brands + scout schedules

**Status:** done · **Depends on:** 002 · **Route(s):** `/brands`, `/brands/new`, `/brands/[id]`

## Goal
The owner can set up what the scout looks for, per brand, from the dashboard (on a phone too): the brand's niche and voice prompts, its languages, which optional modules are on, and one scout schedule with its sources (RSS feeds, subreddits, search queries). When it's done, spec 004 (Topic Scout) has real brands and schedules to read, and Calmisu and Freelancer Instagram have real prompts instead of placeholders. No scout runs here and no paid calls are made.

## Scope
- In: brands list on real data; create / edit / delete a brand; module toggles per brand (`brand_modules`, default off); one scout schedule per brand (cadence preset, sources, active); zod schemas for brand form and `scout_schedules.sources` shared with 004; real prompts for the two seed brands; all screen states.
- Out: running the scout or registering schedules in Trigger.dev (004); module settings beyond the on / off switch (`brand_modules.config`, e.g. repo path or IG account, comes with each module's spec); Telegram (out of MVP); admin view of other owners' brands (010).

## Data
- Migration `..._scout_schedule_per_brand.sql`: `unique (brand_id)` on `scout_schedules` (one schedule per brand in MVP), check that `cron` is not blank.
- `sources` JSON shape (zod in `src/features/brands/schemas.ts`, reused by 004): `{ rss: string[] (http/https URLs), subreddits: string[] (name without r/), queries: string[] }`, each list ≤ 20 items, at least one source in total when the schedule is active.
- Cadence presets stored as cron (UTC): manual only (schedule `active = false`), daily 07:00, every 12 h, every 6 h.
- No new env vars.

## Slices

### [x] 1. Schedule constraint + data layer
- **Build:** migration above; regenerate types. `src/features/brands/schemas.ts` (brand form, sources, cadence presets ↔ cron). `src/lib/db/brands.ts`: `listBrands()` (with enabled module count and schedule summary), `getBrand(id)` (with modules and schedule), `createBrand` (adds all modules off + an inactive schedule in one go), `updateBrand`, `deleteBrand`, `setModuleEnabled`, `saveSchedule`; results as `ok | not_configured | not_found | error` unions; cookie-bound client so RLS applies, filtered by `owner_id`. Local DB tests: owner CRUD, other owner can't read or write, second schedule for a brand fails.
- **Files:** `supabase/migrations/*`, `src/lib/supabase/database.types.ts`, `src/features/brands/schemas.ts`, `src/lib/db/brands.ts`, `src/lib/db/brands.test.ts`
- **Agent:** backend
- **Accept:**
  - [x] `supabase db reset` applies cleanly; types regenerated
  - [x] schema tests: invalid URL, `r/` prefix, empty active schedule and over-long lists are rejected with readable messages
  - [x] local DB tests pass, skipped when the DB is down

### [x] 2. Brands list
- **Build:** `/brands` reads `listBrands()`: card per brand with name, languages, enabled modules, schedule ("Daily 07:00 UTC · 6 sources" / "Manual only"), link to edit; "Add brand" button. States: loading skeleton, empty (next action: add brand), error with retry, not configured, long names / prompts truncated.
- **Files:** `src/app/(dashboard)/brands/*`, `src/features/brands/*`
- **Agent:** designer
- **Accept:**
  - [x] with the local DB and `db:owner`, both seed brands show with their summary
  - [x] every state designed; 375px and 1280px, light and dark

### [x] 3. Create and edit a brand
- **Build:** `/brands/new` and `/brands/[id]`: name, niche prompt, voice prompt, languages (EN / UK checkboxes, at least one); server actions validated with the shared zod schema; field errors inline, result announced; delete with a confirm step (warns that topics and drafts of the brand go too). `not-found` for a missing or foreign id.
- **Files:** `src/app/(dashboard)/brands/new/*`, `src/app/(dashboard)/brands/[id]/*`, `src/features/brands/*`
- **Agent:** designer (actions by backend if needed)
- **Accept:**
  - [x] create → appears in the list with all modules off and schedule "Manual only"; edit saves; delete removes it
  - [x] invalid input shows field errors and keeps the values; labels on all inputs; 44px targets

### [x] 4. Modules and schedule on the brand page
- **Build:** on `/brands/[id]`: modules section (switch per module with one-line description from product.md; modules not built yet are shown but disabled with "Coming later"); schedule section: cadence preset select, three source lists (add / remove rows, paste many lines at once), active switch, save. Validation from the shared schema.
- **Files:** `src/app/(dashboard)/brands/[id]/*`, `src/features/brands/*`
- **Agent:** designer
- **Accept:**
  - [x] toggling a module writes `brand_modules.enabled`; saving the schedule writes `cron`, `sources`, `active`
  - [x] invalid sources show which row is wrong; every state designed; 375px, light and dark

### [x] 5. Real prompts for the seed brands
- **Build:** replace the placeholder niche / voice prompts in `SEED_BRANDS` with the agreed ones and default sources per brand (inactive schedule); `db:owner` fills schedules for existing brands without overwriting prompts already edited.
- **Files:** `src/lib/db/owner.ts`, `src/lib/db/owner.test.ts`, `docs/setup.md`
- **Agent:** backend · **Model:** haiku
- **Accept:**
  - [x] fresh `db:owner` creates both brands with real prompts and an inactive schedule with sources; re-run changes nothing

## External needs
- None for local work. The new migration goes into [setup.md](../setup.md) "Migrations to apply".

## Open questions
- **Decided 2026-12-22:** Telegram is out of MVP (spec 005 moves to a later phase); the scout writes to the dashboard Topics inbox (006), 007 depends only on 006. `telegram_links` stays unused.
- **Decided 2026-12-22:** one schedule per brand; cadence presets stored as UTC cron (manual only, daily 07:00, every 12 h, every 6 h); sources = RSS URLs, subreddits, search queries, ≤ 20 each. No custom cron in MVP.
- **Decided 2026-12-22:** all six modules are listed with switches; modules not built yet are disabled with "Coming later" (in MVP: all of them until 007 ships `blog_writer`).
- **Decided 2026-12-22:** the agent writes the real Calmisu / Freelancer IG prompts and default sources (no medical claims); the owner edits them in the UI.
- `create_brand()` SQL function (security invoker) shipped as its own migration next to the constraint one; both are new and unapplied anywhere but local. (Noted.)
- Short module labels on cards ("Deep research", "Blog", "Instagram", "Images", "Video", "Threads"); reused in slice 4. A non-preset active cron reads "Custom schedule". (Defaults kept.)
- Brand page tab title is a static "Brand" (the name would need a DB read in metadata). (Recommended: fine for MVP.)
- Dashboard navs read `usePathname()` inside `<Suspense>` (fallback: nothing active) so routes with dynamic params prerender under cacheComponents; `drafts/[id]` gets this for free. (Noted.)
- Schedule section sits above Modules (scout is core); a non-preset active cron opens on "Daily 07:00 UTC" with a note that saving replaces it. (Defaults kept.)
- A schedule can be switched on now but nothing runs until 004. Say so on the page? (Recommended: 004 removes the gap; add a one-line note only if 004 slips.)
- **Decided 2026-12-23 (for 004):** schedules run through a Trigger.dev task. The brand page gets a **"Search now"** button that starts a manual scout run, and the schedule section gets a simple form to set the run time (instead of the fixed 07:00 UTC preset). Both are in 004's scope.

## Log
| Date | Slice | Result | Notes / files |
| --- | --- | --- | --- |
| 2026-12-22 | 1 | done | Migrations `20261222140000_scout_schedule_per_brand.sql` (unique `brand_id`, non-blank cron, drops the redundant index) and `20261222140100_create_brand_function.sql` (`create_brand()`, security invoker: brand + 6 modules off + inactive empty schedule in one transaction). `schemas.ts`: brand form, sources (paths like `sources.rss.2` for row errors), presets; manual = `active = false` with placeholder cron `0 7 * * *`. `src/lib/db/brands.ts`: list / get / create / update / delete / module toggle / save schedule, `...For(client, …)` cores for tests. Tests 182/182 with DB up (brands DB suite skips when down). setup.md lists all 4 migrations; data-model.md notes the schedule shape. |
| 2026-12-22 | 5 | done | Done before 2–4 so the UI has real data. `SEED_BRANDS`: real Calmisu / Freelancer IG niche and voice prompts + default sources (3 RSS, 3 subreddits, 2 queries each); `ensureSchedule` adds an inactive schedule only when missing (`SEED_SCHEDULE_CRON` = `MANUAL_PLACEHOLDER_CRON`, checked by a test); `scheduleAdded` in the result and script output. Re-run changes nothing. Tests 187/187. Local owner for UI checks: `owner@example.test`. Files: `owner.ts`, `owner.test.ts`, `scripts/db-owner.ts`, `setup.md`. |
| 2026-12-22 | 2 | done | `/brands`: card per brand (whole card links to `/brands/<id>`; name and niche clamped, `wrap-anywhere`), EN / UK badges, schedule line, module badges or "No modules on", count + Add brand; loading / empty / error with retry / not configured; `loading.tsx`, `error.tsx`; `format.ts` (+ tests). Checked signed in as the seed owner (both brands, "Manual only · 8 sources") and long values on a temporary preview route, 375 / 1280, light / dark. No-env prod run 404s on the `/brands/new` prefetch until slice 3. Tests 191/191. |
| 2026-12-22 | 3 | done | `/brands/new`, `/brands/[id]` (+ loading, error, not-found): name, niche, voice (optional), languages fieldset; server actions `createBrandAction` (→ `/brands/<id>?created=1`, one-time notice), `updateBrandAction` (saves in place, `role="status"`), `deleteBrandAction` (inline confirm, focus managed, → `/brands?deleted=1`); field errors from the shared schema, values kept, focus to first bad field. shadcn `textarea`. Shared nav split into `*-nav-list.tsx` + Suspense in the layout (needed for dynamic-param prerender). No env: form disabled / "can't be loaded" notice. Tests 195/195. |
| 2026-12-23 | 4 | done | Schedule section: cadence select is the only on/off (Manual only = `active=false`, a running preset = `active=true`), three source lists with add / remove, "Paste many" (splits lines, skips blanks / duplicates, caps at 20 with a message), `n / 20` counts, per-row errors from issue paths, values kept (form submits via transition to avoid React's form reset), `schedule: null` handled. Modules section: 6 rows with description and "Coming later", disabled switches show stored state; `AVAILABLE_MODULES = []` in `modules.ts` (007 adds `blog_writer`); `setModuleEnabledAction` refuses unavailable modules, optimistic with rollback. shadcn `switch`, `native-select` (44px). Seed data restored after checks. Tests 203/203. |
| 2026-12-23 | UI check | 16/16 passed | brands, brands/new, topics, usage × mobile/desktop × light/dark, no env. `pnpm ui-check` couldn't start its dev server (another `next dev` of this repo held the lock on :3000), so the same spec ran against a no-env production build on :3199. Screenshots reviewed; signed-in states reviewed per slice from local-DB screenshots. Spec done. |
