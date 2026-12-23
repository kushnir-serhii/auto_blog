# 004 — Topic Scout job

**Status:** done · **Depends on:** 002 · **Route(s):** `/brands/[id]` (schedule time form, duplicate check, "Search now", last run)

## Goal
The owner gets fresh topic ideas for each brand without doing anything: on the brand's schedule (or when they press **Search now** on the brand page) the scout reads the brand's RSS feeds, subreddits and search queries, drops what it has already suggested, lets Haiku score the rest against the brand's niche, and saves the best 3–5 as `topics` rows with a one-line angle and their sources. A run is fast (target 10–20 s) and cheap (~$0.001–0.01), and every paid call is logged in `usage_events` and charged through the coin ledger. The duplicate check has three interchangeable strategies the owner picks per brand and compares with an eval, so the cheapest one that works can win. Spec 006 shows the topics in the Topics inbox; 004 only writes them and shows a "last run" line on the brand page.

## Scope
- In: source fetchers (RSS / Atom, Google News RSS for queries, Reddit JSON) with timeouts and fixtures; three dedupe strategies (basic, Voyage embeddings, Supabase gte-small) behind one interface, selectable per brand; `topic_embeddings` + pgvector lookups; Haiku scoring with structured JSON; topics saved with sources, score and job link; run stats on the job; `scout-run` Trigger.dev task (idempotent, retried, job status, coin hold → charge / release, `usage_events`); hourly dispatcher task; schedule form with run time, time zone and duplicate check; **Search now** with run status and a "last run" line; `pnpm eval:dedupe` comparing the strategies on a labeled set.
- Out: Topics inbox UI and Save / Skip (006); manual run with a custom prompt (006); deep research and writers (007+); Telegram alerts (005); Reddit OAuth; Claude web search tool; any real call to Trigger.dev, Claude, Voyage, Supabase cloud or a live source feed by agents (live evals are run by the owner).

## Data
- Migration `..._topic_scout.sql`:
  - `topics.job_id uuid` → `jobs` (on delete set null) + index;
  - `topic_embeddings (topic_id → topics on delete cascade, brand_id, provider text check in ('voyage','supabase_gte'), model text, embedding vector, created_at)`, primary key `(topic_id, provider)`, RLS like `topics` (read through the brand; writes service role only), HNSW index per provider on the cast column (`embedding::vector(512)` for voyage, `::vector(384)` for gte);
  - `match_brand_topics(p_brand uuid, p_provider text, p_embedding vector, p_threshold float, p_limit int)` → topic ids + similarity (service role only);
  - `scout_schedules.run_hour smallint` (0–23, null = from cron), `timezone text not null default 'UTC'` (IANA), `dedupe text not null default 'voyage'` check in (`basic`, `voyage`, `supabase_gte`);
  - `jobs.result jsonb` (run stats: strategy, items fetched / after basic dedupe / after embedding dedupe / scored / saved, failed sources, ms per step).
- Sources JSON stays as in 003 (`sourcesSchema`).
- New env vars (`.env.example` + setup.md): `VOYAGE_API_KEY` (empty = Voyage fixture vectors), `SCOUT_SOURCES` (`live` | `fixture`, unset = fixture so agents, tests and CI never hit the network). The gte strategy uses the existing Supabase env (Edge Function `embed`); without Supabase env it uses fixture vectors.
- Supabase Edge Function `supabase/functions/embed/` (Deno, `Supabase.ai.Session('gte-small')`), excluded from tsconfig / ESLint.
- Trigger.dev tasks: `scout-run`, `scout-dispatch` (declarative schedule, hourly at :00 UTC).

## Slices

### [x] 1. Scout schema + data layer
- **Build:** migration above; regenerate types. `src/lib/db/topics.ts` (task side, service client): `insertTopics(jobId, brandId, topics[])`, `saveTopicEmbeddings(provider, model, rows)`, `findSimilarTopics(brandId, provider, embedding, threshold)`, `recentTopics(brandId, n)` (titles + source URLs, for basic dedupe and the prompt). `src/lib/db/scout.ts`: `getScoutBrand(brandId)` (prompts, languages, schedule incl. dedupe, owner), `listActiveSchedules()`, `setJobResult(jobId, result)`, `getLastScoutRun(brandId)` (cookie client: status, time, topics found, cost, stats). Lint: `src/trigger/**` and task-only modules can't be imported from app code (002 open question). Local DB tests: insert + similarity lookup per provider, other owner can't read topics or embeddings, RLS on every new table.
- **Files:** `supabase/migrations/*`, `src/lib/supabase/database.types.ts`, `src/lib/db/topics.ts`, `src/lib/db/scout.ts`, tests, `eslint.config.mjs`, `docs/data-model.md`, `docs/setup.md`
- **Agent:** backend
- **Accept:**
  - [x] `supabase db reset` applies cleanly; types regenerated; RLS on `topic_embeddings` (checked by the RLS test)
  - [x] similarity lookup returns a near-identical past topic for its provider only and ignores another brand's topics
  - [x] tests pass with the DB down (DB suites skipped)

### [x] 2. Source fetchers
- **Build:** `src/lib/sources/`: `fetchRss(url)`, `fetchGoogleNews(query, language)`, `fetchSubreddit(name)` → `SourceItem { title, url, summary, publishedAt, source: { kind, ref } }`, zod-validated, 8 s timeout each, generic User-Agent; `fetchAllSources(sources)` runs everything in parallel (`Promise.allSettled`), keeps items from the last 3 days, ≤ 10 per source, drops duplicate URLs / titles, and reports failures per source without failing the run. XML via `fast-xml-parser` (approved). Fixture mode (`SCOUT_SOURCES` not `live`): canned feeds from `src/lib/sources/fixtures/`. Tests on the fixtures: RSS 2.0, Atom, Google News, Reddit JSON, a broken feed, a timeout.
- **Files:** `src/lib/sources/*`, `src/lib/env.ts`, `.env.example`, `package.json`
- **Agent:** backend
- **Accept:**
  - [x] every source kind parses its fixture; a broken or slow source is reported, the others still return
  - [x] no network in tests or with `SCOUT_SOURCES` unset

### [x] 3. Dedupe strategies + embedding clients
- **Build:** `src/lib/embeddings/`: one `EmbeddingProvider` interface (`id`, `model`, `dimensions`, `embed(texts)` → vectors + usage); `voyage` (plain `fetch`, `voyage-3.5-lite`, 512 dims, batch, timeout, zod) and `supabase-gte` (POST to the `embed` Edge Function, 384 dims); each in fixture mode without its env (deterministic hashed vectors: same text → same vector). `embedWithUsage` writes one `usage_events` row per call (provider `voyage` with real cost from `prices.ts`; `supabase` with cost 0 and units, so runs stay comparable). `supabase/functions/embed/index.ts` (gte-small, batch, input limits). `src/features/scout/dedupe/`: `DEDUPE_STRATEGIES = ['basic','voyage','supabase_gte']` with labels; `basic` = normalized URL + title match against recent topics and within the batch; the two embedding strategies run `basic` first, then drop items above the provider's threshold (constants, tuned by slice 8). Prices into `prices.ts` and coins-and-costs.md.
- **Files:** `src/lib/embeddings/*`, `src/features/scout/dedupe/*`, `supabase/functions/embed/*`, `src/lib/usage/*`, `src/lib/env.ts`, `.env.example`, `tsconfig.json`, `eslint.config.mjs`, `docs/coins-and-costs.md`, `docs/architecture.md`, tests
- **Agent:** backend
- **Accept:**
  - [x] every embedding call → one `usage_events` row (memory sink test; local DB test)
  - [x] each strategy drops a repeated item and keeps a new one on fixtures; no network in tests

### [x] 4. Scout pipeline + `scout-run` task
- **Build:** `src/features/scout/` (pure, testable): load brand → `coin_hold` (estimate 5 coins; `super_admin` skips the check) → fetch sources → dedupe with the brand's strategy → Haiku scores the rest (≤ 60 items) against niche / voice prompts with the last 20 topic titles as "already covered", structured JSON (`title`, `angle`, `score` 0–1, source indexes), in the brand's first language, Calmisu-safe prompt (no medical claims) → keep up to 5 with score ≥ 0.6 → save topics with the job id, plus their embeddings for the strategy used → `jobs.result` stats → `coin_charge` actual / `coin_release` on failure → job `succeeded` / `failed`. `src/trigger/scout/scout-run.ts` only orchestrates (job id from run id or payload, idempotency key = job id, retries, max 60 s). LLM fixture `scout-score.json`.
- **Files:** `src/features/scout/*`, `src/trigger/scout/scout-run.ts`, `src/lib/llm/fixtures/*`, `src/lib/llm/models.ts`, tests
- **Agent:** backend
- **Accept:**
  - [x] fixture run against the local DB, for each strategy: job `succeeded`, 3–5 topics with sources, embeddings for embedding strategies, `jobs.result` stats, `usage_events` for every call, ledger hold → charge
  - [x] a second fixture run with the same items saves no duplicates
  - [x] a failing step marks the job `failed`, releases the hold and rethrows; a retry reuses the same job

### [x] 5. Schedule dispatcher
- **Build:** `isScheduleDue(schedule, now)` (pure: cadence + run hour in the schedule's time zone, DST-safe via `Intl`; "every 12 h / 6 h" start at the run hour); `src/trigger/scout/scout-dispatch.ts` (`schedules.task`, cron `0 * * * *`): lists active schedules, triggers `scout-run` for each due brand with idempotency key `<brandId>:<hour ISO>`, skips a brand whose last run is still queued / running.
- **Files:** `src/features/scout/schedule-time.ts`, `src/features/scout/dispatch-due-scouts.ts` (+ tests), `src/trigger/scout/scout-dispatch.ts`
- **Agent:** backend
- **Accept:**
  - [x] tests: daily / 12 h / 6 h in UTC and Europe/Kyiv, both DST switches, inactive schedules never due
  - [x] dispatcher test with a fake trigger: due brands get exactly one run per hour

### [x] 6. Run time, time zone and duplicate check on the schedule form
- **Build:** cadence select keeps Manual only / Daily / Every 12 hours / Every 6 hours; for running cadences a run-time select (00:00–23:00) and a time-zone select (UTC, Europe/Kyiv, Europe/Warsaw, Europe/London, America/New_York, plus the browser's zone if missing; a never-saved schedule starts on the browser's zone); hint spells out the run times ("Runs at 09:00 and 21:00, Europe/Kyiv"). "Duplicate check" select (Basic — links and titles, free · Voyage embeddings · Supabase gte-small, free) with a one-line hint each; it applies to manual runs too. `scheduleFormSchema` / `scheduleFormToRow` write `cron` (generated), `run_hour`, `timezone`, `dedupe`; brands list line reads e.g. "Daily 09:00 Europe/Kyiv · 8 sources". Existing rows read as before (run hour from the stored cron, UTC).
- **Files:** `src/features/brands/*`, `src/lib/db/brands.ts`, tests
- **Agent:** designer (schema / data by backend if needed)
- **Accept:**
  - [x] saving writes `cron`, `run_hour`, `timezone`, `dedupe`; reload shows the same values; invalid values show a field error
  - [x] labels on all inputs, 44px targets, 375px and 1280px, light and dark

### [x] 7. Search now + last run
- **Build:** on `/brands/[id]` (schedule section): **Search now** → server action: refuses while a run is queued / running for the brand, creates the job, triggers `scout-run` through Trigger.dev when `TRIGGER_SECRET_KEY` is set, otherwise runs the same pipeline inline (fixtures in local dev). Status line with `role="status"`: "Searching…" → "Found 4 new topics" (link to `/topics`) / "No new topics this time" / error with Retry; polls the job every 2 s while it runs. "Last run" line from `getLastScoutRun`: time, result, topics found, cost, duplicate check used and what it dropped ("Last run 09:00 · 4 topics · $0.002 · Voyage dropped 7 of 38"). Disabled with a reason when the brand has no sources or Supabase isn't configured.
- **Files:** `src/features/scout/*` (actions, UI), `src/features/brands/brand-schedule-section.tsx`, `src/app/(dashboard)/brands/[id]/*`
- **Agent:** designer (action by backend)
- **Accept:**
  - [x] with the local DB and fixtures: Search now → job succeeds → status shows the count → last run line updates; a second click while running is refused with a message
  - [x] every state designed (idle, running, found, none found, failed, no sources, not configured); 375px, light and dark

### [x] 8. Dedupe eval
- **Build:** labeled set `evals/dedupe/dataset.json` (~80 pairs: same story / different headline, same topic / different story, unrelated; EN and UA; wellness and freelance niches) + `pnpm eval:dedupe [--strategy <id>] [--live]`: runs each strategy, sweeps thresholds, prints precision / recall / F1, latency and cost per strategy and the best threshold; writes `evals/dedupe/results/<timestamp>.md` (git-ignored). Default fixture mode (checks the harness only); `--live` uses the real keys and is run by the owner. Cost of a live run is logged to `usage_events` only when a DB is configured, otherwise printed.
- **Files:** `evals/dedupe/*`, `src/features/scout/dedupe/eval/*`, `scripts/eval-dedupe.ts`, `scripts/register-src-alias.ts`, `package.json`, `.gitignore`, `docs/setup.md` (how to run live)
- **Agent:** backend
- **Accept:**
  - [x] fixture run prints a table for all three strategies and writes the report; unit test for the metrics
  - [x] no network without `--live`

## External needs
- Voyage AI account and `VOYAGE_API_KEY` (free tier covers MVP use).
- Supabase: deploy the `embed` Edge Function (`supabase functions deploy embed`, owner only) to use the gte strategy in production.
- Trigger.dev: deploy the tasks (`pnpm trigger:deploy`, owner only) and set `SUPABASE_*`, `ANTHROPIC_API_KEY`, `VOYAGE_API_KEY`, `SCOUT_SOURCES=live` in the Trigger.dev project env; `TRIGGER_SECRET_KEY` in Vercel for Search now.
- Apply the new migration (setup.md "Migrations to apply").
- Run `pnpm eval:dedupe --live` with real keys to pick the strategy and thresholds.

## Open questions
- **Decided 2026-12-23:** spec moved to `ready`; all recommended answers below accepted.
- **Decided 2026-12-23:** `topics.job_id` links a topic to its run; deleting a brand keeps its jobs and usage rows (cost history survives).
- **Decided 2026-12-23:** `fast-xml-parser` added for RSS / Atom. Queries go to Google News RSS (free); no Claude web search tool in MVP. Reddit JSON blocked from cloud IPs is reported per source, not fatal. Live fetch only with `SCOUT_SOURCES=live`. Items from the last 3 days, ≤ 10 per source, ≤ 60 to Haiku.
- **Decided 2026-12-23:** dedupe is selectable per brand in the UI and compared in an eval: `basic` (URL + title, free), `voyage` (`voyage-3.5-lite`, 512 dims, default), `supabase_gte` (gte-small in a Supabase Edge Function, 384 dims, free). Embedding strategies run basic first. Embeddings live in `topic_embeddings` per provider, so switching strategy keeps both histories.
- **Decided 2026-12-23:** up to 5 topics with score ≥ 0.6 (0 is a successful run); topics in the brand's first language; hold 5 coins → charge actual / release on failure; `super_admin` never blocked.
- **Decided 2026-12-23:** one hourly dispatcher task (whole-hour run times); run hour + time zone per schedule (short zone list + browser zone; never-saved schedules start on the browser zone; existing ones stay UTC); 12 h / 6 h start at the run hour.
- `src/features/scout/**` may import the task-side DB modules (`@/lib/db/topics`, `@/lib/db/scout-tasks`; they take the client as an argument) because the pipeline and the inline Search now action live there; the service client and `@/trigger/**` stay blocked. (Accepted.)
- `insertTopics` doesn't check for an earlier attempt; the slice 4 pipeline skips saving when topics with its `job_id` already exist. (Handled in slice 4.)
- **Decided 2026-12-23:** Search now runs inline in fixture mode without Trigger.dev env; polls every 2 s; second click while running is refused; last run line shows time, result, topics, cost and dedupe stats.

- Freelancer fixtures: the "AI tools developers" feed and the "new AI coding tools this week" query map to the same Google News fixture, so the query's items all drop as duplicates. Fine for dedupe tests; slice 4 may add a separate fixture. (Noted.)
- Feeds are decoded as UTF-8 only; a declared other charset is ignored. (Recommended: fine for MVP sources.)

- gte with Supabase env set but the `embed` function not served (local dev) fails over HTTP. (Decided: keep the error visible; slice 7 shows a readable message suggesting `supabase functions serve embed` or another duplicate check. No silent fixture fallback.)
- Fixture vectors score reworded headlines ~0.45–0.6, so in fixture mode only near-identical texts pass 0.88 / 0.90; the fixture eval shows low recall. Real numbers come from `--live`. (Noted.)
- Item embedding text = title + first 200 chars of summary, no publisher (it would pull different stories of one outlet together). (Accepted.)
- Voyage usage is logged at list price even inside the free tier, so runs stay comparable. (Accepted.)

- A retry after a failed attempt is free: the first attempt releases its hold, and `coin_hold` allows one hold per job, so the retry's charge is `settled: false` (usage is still logged). (Recommended: decide in 010 with real billing, e.g. release only on the last attempt.)
- If a run crashes after saving but before writing stats, the resumed run writes minimal stats (counts = saved, ms 0 except total). (Noted.)
- Structured outputs reject JSON Schema limits such as min / max, lengths and `maxItems`; `callLlm` sent raw `z.toJSONSchema`. **Fixed 2026-12-23:** `callLlm` now sends `zodOutputFormat(schema)` from the SDK (moves unsupported limits into descriptions; the zod schema still validates the reply); a test checks the scout and ping schemas. A Haiku title over 120 characters still fails validation and the run retries. (Noted.)
- The inline Search now (slice 7) can't use `configure-usage-sink` (lint-blocked in `src/features`); it sets `new SupabaseUsageSink(admin)` itself. (For slice 7.)

- Spring-forward: a run hour that doesn't exist that day runs at the next local hour (Kyiv 03:00 on 29 Mar → 04:00); fall-back repeats fire once; half-hour zones run at HH:30. (Accepted.)
- Trigger.dev idempotency keys are created with `scope: "global"` (a plain string inside a task is scoped to the parent run). Search now (slice 7) uses a global key too. (For slice 7.)
- `cronToPreset` / `scheduleToPreset` in `brands/schemas.ts` only know the old preset crons; slice 6 switches them to `parseScheduleCron` so generated crons (`0 9,21 * * *`) read back. (For slice 6.)
- A dispatcher run more than an hour late misses that hour (no catch-up); a job queued / running for ≥ 15 min counts as stuck and a new run starts. (Recommended: fine for MVP.)

- The browser's time zone is preselected only for a schedule that doesn't exist yet or has no run hour and is off; a running schedule saved before 004 stays UTC until the owner changes it. Default run time 07:00. Chromium's "Europe/Kiev" alias maps to the listed "Europe/Kyiv". (Accepted.)
- When Manual only is picked, run time and zone are kept as hidden fields; a tampered hidden value shows only the form-level message. (Accepted.)

- Live eval cost is printed, not written to `usage_events` (writing needs an owner and a job). Deviation from the slice text. (Accepted for an owner-run script.)
- Plain-Node scripts resolve `@/` through `scripts/register-src-alias.ts` (Node's built-in `registerHooks`, no new library). (Accepted.)
- `--live` refuses Voyage without `VOYAGE_API_KEY` and gte without Supabase env, so a live run never silently uses fixture vectors. Fixture numbers only prove the harness; run `pnpm eval:dedupe --live` to set real thresholds. (Noted.)

- The "already running" check and job creation aren't atomic; two requests at the same instant could both start a run (the button is disabled while running). (Recommended: partial unique index on scout jobs per brand while queued / running, in 006 or 010.)
- Without `TRIGGER_SECRET_KEY` Search now runs inline in the server action; live runs (10–20 s) may hit Vercel's function limit, so production needs the Trigger.dev key. The 2 s polling path is covered by a fake-trigger DB test, not checked in a browser (no Trigger env locally). (Noted; setup.md lists the key.)
- Last-run time reads "Dec 23, 09:00 UTC" to match the Usage page; an unknown failure shows the stored error cut to 120 characters. (Accepted.)
- Local test data for `owner@example.test`: 8 topics (4 per seed brand) with embeddings, 7 scout jobs, their usage and ledger rows; kept for 006. (Noted.)

## Log
| Date | Slice | Result | Notes / files |
| --- | --- | --- | --- |
| 2026-12-23 | 1 | done | Migration `20261223100000_topic_scout.sql`: `topics.job_id`, `topic_embeddings` (PK topic+provider, composite FK to topics, dims check 512 / 384, partial HNSW per provider, RLS select via brand / admin, no writes for authenticated), `match_brand_topics()` (service role, per-provider branch, iterative scan, `invalid_provider` / `invalid_dimensions`), `scout_schedules.run_hour / timezone / dedupe`, `jobs.result`. `src/lib/db/topics.ts`, `scout-tasks.ts` (task side), `scout.ts` (`getLastScoutRun`, server-only), `src/lib/embeddings/providers.ts`, `src/features/scout/strategies.ts`, `run-stats.ts`; ESLint blocks `@/trigger/**` and task DB modules outside `features/scout`. Tests 228/228 DB up, 136 + 92 skipped DB down. |
| 2026-12-23 | 2 | done | `fast-xml-parser` 5.12.1. `src/lib/sources/`: `fetchRss` (RSS 2.0 / RDF / Atom), `fetchGoogleNews` (title split into `publisher`), `fetchSubreddit` (top.json, no stickied / NSFW), `fetch-text.ts` (8 s timeout incl. body, 2 MB cap, UA `auto-blog-scout/0.1`), `fetchAllSources` (parallel, 3-day window, ≤ 10 per source, URL / title dedupe, per-source failures and timings), `normalize.ts`; fixture mode = canned bodies through the same parsers, dates relative to now, near-duplicates built in. `getScoutSourcesMode()` (only `SCOUT_SOURCES=live` fetches). Tests 254/254. |
| 2026-12-23 | 3 | done | `src/lib/embeddings/`: `EmbeddingProvider`, `voyage.ts` (voyage-3.5-lite, 512 dims, batches of 128, 15 s, zod), `supabase-gte.ts` (Edge Function `embed`, 384 dims, batches of 64), deterministic fixture vectors, `embedWithUsage` (one `usage_events` row per call: `voyage` at $0.02/1M, `supabase` at $0; none for empty input). `supabase/functions/embed/` (gte-small, excluded from tsconfig / ESLint). `src/features/scout/dedupe/`: strategy options, thresholds (0.88 / 0.90), basic, `dedupeItems` (past topics + in-batch, returns embeddings and stats), `cosineSimilarity`. `getVoyageEnv`, prices, Usage page provider labels. Docs: coins-and-costs (scout ~$0.002–0.01), architecture, setup (Voyage, Edge Functions). Tests 284/284 DB up, 191 + 93 skipped DB down. |
| 2026-12-23 | 4 | done | `src/features/scout/run-scout-job.ts` (`runScoutJob`: job → hold 5 → fetch → dedupe → Haiku score ≤ 60 items → pick ≤ 5 ≥ 0.6, drop titles matching recent topics and, for embedding strategies, topic vectors near past / better topics → save topics + embeddings → stats → charge actual → succeeded; release + failed on error; resumes a crashed-after-save attempt without rescoring), `score-prompt.ts` (niche / voice, first language, no medical claims, already-covered titles), `score-schema.ts`, `pick-topics.ts`, `scout-run-error.ts` (non-retryable: brand not found, no sources, insufficient coins → `AbortTaskRunError`). `src/trigger/scout/scout-run.ts` (orchestration, step timings logged). LLM fixture `scout-score.json`. Fixture runs: 19–53 ms, ~$0.0003, 1–2 coins. Fix: `callLlm` uses `zodOutputFormat`. Tests 304/304. |
| 2026-12-23 | 5 | done | `schedule-time.ts` (pure, client-safe: `runHours`, `scheduleCron` in local hours, `parseScheduleCron`, `effectiveRunHour` (old rows keep their UTC preset hours), `localHour`, `isValidTimeZone`, `isScheduleDue` over (previous, current] local hours, `describeRunTimes`). `dispatch-due-scouts.ts` (due brands → job id `jobIdForRun("scout:<brand>:<hour>")`, key `<brand>:<hour>`; skips already started / in progress / invalid zone; stuck jobs reported). `scout-dispatch.ts` (`schedules.task` hourly, `batchTrigger` with global idempotency keys). `getLatestScoutJob`. Tests 326/326. |
| 2026-12-23 | 6 | done | Schedule form: cadence (Manual only / Daily / Every 12 hours / Every 6 hours), Run time 00–23 and Time zone (UTC, Kyiv, Warsaw, London, New York + browser / stored zone via `useSyncExternalStore`, no hydration mismatch) for running cadences, hint "Runs at 09:00 and 21:00, Europe/Kyiv.", Duplicate check select with hints for every cadence. Schema: `runHour`, `timezone` (`isValidTimeZone`), `dedupe`; row: generated cron + `run_hour` / `timezone` / `dedupe`; `cronToPreset` via `parseScheduleCron` (`schedule-time.ts` now owns the cadence list, no circular import). Brands list line "Daily 09:00 Europe/Kyiv · 8 sources". New: `brand-schedule-time-fields.tsx`, `brand-dedupe-field.tsx`, `use-browser-time-zone.ts`. Checked in the browser (save + reload, error, 375 / 1280, light / dark); seed schedule restored. Tests 333/333. |
| 2026-12-23 | 8 | done | Built in a worktree in parallel with slice 6, cherry-picked. `evals/dedupe/dataset.json` (80 hand-written pairs: 25 reworded incl. 4 EN↔UK, 10 URL variants, 25 same topic / different story, 20 unrelated; 54 EN / 26 UK). `src/features/scout/dedupe/eval/` (dataset zod, metrics, threshold sweep 0.70–0.95, runner, report). `pnpm eval:dedupe [--strategy] [--threshold] [--live]` → table + `evals/dedupe/results/*.md|json` (git-ignored); `mode: "fixture"` override on embedding clients. Fixture: all strategies precision 1.00, recall 0.29 at current thresholds (URL variants only). Tests 347/347. |
| 2026-12-23 | 7 | done | `src/features/scout/actions.ts` (thin, zod), `start-scout-run.ts` (`startScoutRunFor`: owner check on the cookie client, refuses while queued / running < 15 min or with no sources; Trigger.dev path creates the queued job and triggers `scout-run` with a global idempotency key = job id; otherwise inline run with the Supabase usage sink), `trigger-scout-run.ts`, `search-now-state.ts` (messages, last-run line, dedupe summary), `search-now.tsx` (44px button, `role="status"` / `role="alert"`, Retry, 2 s polling up to 2 min), `search-now-status.tsx`, `last-run-line.tsx`; `getScoutRun` in `src/lib/db/scout.ts`; Search now block at the top of the schedule section. Checked in the browser: found 4 → none on the second run → refused while running; 375 / 1280, light / dark. Tests 360/360. |
| 2026-12-23 | UI check | 16/16 passed | brands, brands/new, topics, usage × mobile/desktop × light/dark, no env. `pnpm ui-check` couldn't start its dev server (another `next dev` of this repo, not started by the agent, held the lock on :3000), so the same spec ran from a scratch config against a no-env production build (`next start` on :3199). Screenshots reviewed; signed-in brand page states (schedule form, Search now, last run) reviewed from the slice 6 / 7 local-DB screenshots. Spec done. |
