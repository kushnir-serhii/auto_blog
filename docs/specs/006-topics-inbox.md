# 006 — Topics inbox

**Status:** done · **Depends on:** 003, 004 · **Route(s):** `/topics`

## Goal
The owner opens **Topics** (on a phone too) and sees what the scout found for every brand: title, one-line angle, score, brand, when, and the sources behind it. They triage with **Save** or **Skip** (and undo), filter by brand and status, and can start a search right there for one brand with an optional **focus** ("this week: sleep and screens") that steers that run only. Module actions (Blog, IG) appear on a topic only for modules the brand has on; none are built yet, so 007 adds the first (Blog). When it's done the core loop of the MVP works end to end: schedule or Search → topics → Save / Skip.

## Scope
- In: Topics page on real data with status tabs (New, Saved, Skipped) and a brand filter in the URL, pagination, topic cards with sources, Save / Skip / Undo (optimistic, announced), module-action slot driven by enabled + available modules (empty until 007); manual search with an optional focus prompt on the Topics page; scout pipeline support for the focus; one-run-at-a-time guarantee in the DB (from 004's open question); all screen states.
- Out: Blog / IG drafts (007 / 008), editing a topic, deleting topics, topic detail page, Telegram (005), new-topic count badge in the nav, full-text search over topics.

## Data
- Migration `..._one_scout_run_per_brand.sql`: partial unique index on `jobs (brand_id) where kind = 'scout' and status in ('queued','running')`. Code that finds a stuck job (≥ 15 min) marks it `failed` ("stuck") before creating a new one.
- `topics.status` stays `new | saved | skipped | used`; owners change `new ↔ saved ↔ skipped` through RLS (`topics_update_own`); `used` is set by writers (007+) only.
- Focus: stored in `jobs.result.focus` (owner's own text, ≤ 300 chars) so the last-run line can show it; scout-run payload gains `focus?`.
- No new env vars, no new accounts.

## Slices

### [x] 1. Inbox data layer + one run per brand
- **Build:** migration above (+ types). `src/lib/db/topics-inbox.ts` (cookie client, filtered by owner through brands): `listInboxTopics({ status, brandId?, page })` → topics with brand name, angle, score, sources (lenient parse), created_at, newest first, 20 per page, total; `countInboxTopics({ brandId? })` → counts per status; `setTopicStatus(id, status)` (`new | saved | skipped` only; `used` topics refuse with a readable message) → updated row; results as `ok | not_configured | not_found | error` unions like `brands.ts`. Stuck-job handling in `start-scout-run.ts` and `dispatch-due-scouts.ts` (mark stuck → failed, then create); a unique-violation on create maps to "A search is already running for this brand." Local DB tests: list / counts / filter / pagination, status change, `used` refused, other owner can't read or change, second queued scout job for a brand fails, stuck job replaced.
- **Files:** `supabase/migrations/*`, `src/lib/supabase/database.types.ts`, `src/lib/db/topics-inbox.ts`, `src/features/scout/start-scout-run.ts`, `src/features/scout/dispatch-due-scouts.ts`, tests, `docs/data-model.md`, `docs/setup.md`
- **Agent:** backend
- **Accept:**
  - [x] `supabase db reset` applies cleanly; types regenerated
  - [x] DB tests for every function above pass; skipped when the DB is down

### [x] 2. Topics inbox page
- **Build:** `/topics`: page header; tabs New / Saved / Skipped with counts (`?status=`), brand filter select (`?brand=`, "All brands"), list of topic cards: title (wraps), angle, score as a small badge ("0.82"), brand name, relative date with exact UTC time in `title`, sources (up to 3 shown as links with publisher / host, "+2 more" expands; links `target="_blank" rel="noopener noreferrer"`), actions: **Save** / **Skip** (on New), **Skip** / **Move to New** (on Saved), **Restore** (on Skipped); optimistic with rollback and an announced result ("Saved. Undo"), item leaves the tab with an **Undo** for a few seconds. Module-action slot: `topicModuleActions(brandModules)` returns actions only for modules that are enabled and available (`AVAILABLE_MODULES` is empty until 007) — renders nothing now. Pagination via `?page=`. States: loading skeleton, empty per tab (New: "No new topics" + Search link / Saved / Skipped variants), filtered empty, error with retry, not configured, long titles / angles / URLs.
- **Files:** `src/app/(dashboard)/topics/*`, `src/features/topics/*`
- **Agent:** designer
- **Accept:**
  - [x] with the local DB: 004's test topics show; Save / Skip / Undo / Restore move topics between tabs and persist on reload
  - [x] every state designed; 375px and 1280px, light and dark; 44px targets; results announced

### [x] 3. Focus prompt in the scout pipeline
- **Build:** `runScoutJob` input `focus?: string` (trimmed, ≤ 300 chars, zod): the scoring prompt gets an "Owner's focus for this run" block (topics must still fit the niche; no medical claims); the focus is also searched as one extra Google News query for this run only (in the brand's first language); stored in `jobs.result.focus`; `scout-run` payload and `startScoutRunFor` / `triggerScoutRun` pass it; run stats schema accepts it. The dispatcher never sets it. A focus with no other sources is allowed (the extra query is a source).
- **Files:** `src/features/scout/*`, `src/trigger/scout/scout-run.ts`, tests
- **Agent:** backend
- **Accept:**
  - [x] fixture run with a focus: the prompt contains it, an extra query source is fetched, `jobs.result.focus` is stored; without focus nothing changes (existing tests pass)
  - [x] focus over 300 chars or blank-only is rejected / treated as none with a readable message

### [x] 4. Search with a focus on the Topics page
- **Build:** a "Search for topics" panel on `/topics` (collapsed behind a button on mobile): brand select (defaults to the brand filter, else the first brand), optional **Focus** textarea (≤ 300 chars, counter, hint "Steers this search only, e.g. 'sleep and screens'"), **Search** button → `startScoutRunAction(brandId, focus)`; same status flow as the brand page (Searching… → Found N new topics / none / error with Retry, polling on the Trigger.dev path); on finish the New tab refreshes and new topics show first. The brand page Search now keeps working without focus. The brand page last-run line shows `Focus: "…"` when a run had one.
- **Files:** `src/features/topics/*`, `src/features/scout/*`, `src/app/(dashboard)/topics/*`
- **Agent:** designer
- **Accept:**
  - [x] with the local DB and fixtures: a search with a focus finishes and the New tab shows the new topics; the refused / no-brand / error states work
  - [x] labels, counter announced politely, 44px targets; 375px and 1280px, light and dark

## External needs
- None new. Apply the new migration (setup.md "Migrations to apply"). Everything from 004 still applies (see setup.md "Owner checklist").

## Open questions
- **Decided 2026-12-23 (defaults; the owner asked to continue without input and review later):** spec moved to `ready`. Tabs New / Saved / Skipped (no "Used" tab until 007 creates used topics); 20 per page; newest first; score shown as a two-decimal badge; Save / Skip are reversible with Undo; module actions only for enabled **and** built modules (none until 007); focus ≤ 300 chars, used in the prompt and as one extra Google News query, stored in `jobs.result.focus`; the Topics page search panel sits above the list; the 004 open question on concurrent starts is closed with a partial unique index and stuck jobs marked failed.
- **Open (slice 1):** when the `scout-run` task's own `createJob` loses the one-active-run race (23505), Trigger.dev retries it; could be made non-retryable.
- **Open (slice 2):** tab counts update when the server replies, not optimistically (fast on the local DB).
- **Open (slice 3):** a saved Google News query is capped at 200 chars, a focus at 300; the focus query is fine with Google News and the stored source fields allow 2,000.
- **Open (slice 4):** for a brand with no sources the hint "Add a focus to search." stays after a focus is typed; `startScoutRunAction` revalidates only the brand page (the Topics page refreshes through `router.refresh()`).
- **Open (slice 1):** `topics_update_own` still lets an owner edit other topic columns (title, angle) through the API; existing behaviour, not used by the UI.

## Log
| Date | Slice | Result | Notes / files |
| --- | --- | --- | --- |
| 2026-12-23 | 1 | done: partial unique index + `used` guard trigger, `topics-inbox.ts` (list / counts / set status), stuck jobs failed before a new run in Search now and the dispatcher, 23505 → "already running"; 377 tests green | `supabase/migrations/20261223120000_one_scout_run_per_brand.sql`, `src/lib/db/topics-inbox.ts` (+ test), `src/lib/db/jobs.ts`, `src/lib/db/scout-tasks.ts`, `src/features/scout/start-scout-run.ts`, `src/features/scout/dispatch-due-scouts.ts` (+ tests), `docs/data-model.md`, `docs/setup.md` |
| 2026-12-23 | 2 | done: `/topics` with New / Saved / Skipped tabs + counts, brand filter, pagination, topic cards with sources ("+N more"), optimistic Save / Skip / Move to New / Restore with announced Undo (8 s, pauses on hover / focus), module-action slot (empty until 007), all states; checked with Playwright on the local DB at 375 / 1280, light / dark; 397 tests green | `src/app/(dashboard)/topics/{page,loading,error}.tsx`, `src/features/topics/*` |
| 2026-12-23 | 3 | done: `focus.ts` (≤ 300, blank = none, extra Google News query), focus in a delimited prompt block that only steers the pick, stored in `jobs.result.focus`, passed through Search now and the `scout-run` payload (not the dispatcher); a focus counts as a source; 412 tests green | `src/features/scout/{focus,run-scout-job,run-stats,score-prompt,start-scout-run,search-now-state,actions}.ts` (+ tests), `src/trigger/scout/scout-run.ts` |
| 2026-12-23 | 4 | done: "Search for topics" panel on `/topics` (brand select, optional focus with counter announced near the limit, collapsed on mobile), shared `useScoutSearch` hook (brand page Search now uses it too), "Show new topics" link when the new topics aren't on screen, New empty state opens the panel, last-run line shows `Focus: "…"`; checked with Playwright on the local DB; 415 tests green | `src/features/scout/{use-scout-search.ts,search-now.tsx,search-now-status.tsx,search-now-state.ts}`, `src/features/topics/{topics-search-panel,topics-search-link}.tsx`, `open-topics-search.ts`, `format.ts`, `topics-content.tsx`, `topics-empty.tsx`, `topics-skeleton.tsx` (+ tests) |
| 2026-12-23 | UI check | passed 8/8 (`/topics`, `/brands`, 375 / 1280, light / dark). The repo's own `next dev` was already running on :3000, so it ran against that server, signed out, so it shows sign-in; signed-in states were checked with Playwright on the local DB in slices 2 and 4 and the screenshots reviewed | `e2e/screenshots/006/` (git-ignored) |
