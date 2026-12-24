# Data model (draft)

```sql
create type app_role as enum ('super_admin', 'admin', 'user');
create type module_key as enum ('deep_research','blog_writer','ig_post','image_gen','video_gen','threads_post');
create type draft_status as enum ('generating','pending_review','approved','rejected','published','failed');
create type ledger_kind as enum ('topup','hold','charge','refund','release','grant');

create table profiles (
  id uuid primary key references auth.users,
  role app_role not null default 'user',
  display_name text,
  created_at timestamptz default now()
);

create table brands (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles,
  name text not null,
  niche_prompt text not null,          -- what topics fit this brand
  voice_prompt text,                   -- tone, style
  languages text[] default '{en}',
  created_at timestamptz default now()
);

create table brand_modules (
  brand_id uuid references brands on delete cascade,
  module module_key,
  enabled boolean not null default false,
  config jsonb default '{}',           -- e.g. repo path, IG account id, image model
  primary key (brand_id, module)
);

create table scout_schedules (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid unique references brands on delete cascade,  -- one schedule per brand (003)
  cron text not null,                  -- UTC preset, e.g. '0 7 * * *'; not blank; manual = active false
  sources jsonb not null,              -- { rss: [], subreddits: [], queries: [] } (src/features/brands/schemas.ts)
  active boolean default true
);

create table topics (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid references brands on delete cascade,
  title text not null,
  angle text,
  sources jsonb,
  score numeric,
  job_id uuid references jobs,         -- scout run that found it (004)
  -- embeddings live in topic_embeddings, one per provider (004)
  status text default 'new',           -- new | saved | skipped | used
  created_at timestamptz default now()
);

create table drafts (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid references topics,
  brand_id uuid references brands,
  channel text not null,               -- blog | instagram
  content jsonb not null,              -- markdown/frontmatter or caption/slides
  media jsonb default '[]',            -- storage paths
  status draft_status default 'generating',
  published_ref text,                  -- commit sha or IG media id
  created_at timestamptz default now()
);

create table jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references profiles,
  kind text not null,                  -- scout | research | write | image | video | publish
  ref_id uuid,
  status text default 'queued',
  est_coins int, error text,
  created_at timestamptz default now()
);

create table usage_events (            -- real provider cost, always logged
  id bigserial primary key,
  job_id uuid references jobs,
  provider text, model text,
  units jsonb,                         -- tokens, searches, images, seconds
  cost_usd numeric(10,5) not null,
  created_at timestamptz default now()
);

create table coin_ledger (             -- append-only
  id bigserial primary key,
  owner_id uuid references profiles,
  kind ledger_kind not null,
  coins int not null,                  -- +topup/grant/refund/release, -hold/charge
  job_id uuid references jobs,
  note text,
  created_at timestamptz default now()
);
create view coin_balances as
  select owner_id, sum(coins) as balance from coin_ledger group by owner_id;

create table telegram_links (
  owner_id uuid primary key references profiles,
  chat_id bigint not null,
  linked_at timestamptz default now()
);
```

Applied in `supabase/migrations/20261222120000_core_schema.sql` (spec 002) with these changes to the draft above:
- every table has `created_at timestamptz not null default now()` (`telegram_links` keeps `linked_at`);
- `not null`: `brand_id` on child tables, `drafts.topic_id`, `topics.status`, `topics.sources` (default `'[]'`), `scout_schedules.active`, `brand_modules.config`, `drafts.media`, `drafts.status`, `brands.languages`;
- checks: `topics.status` in (new, saved, skipped, used), `drafts.channel` in (blog, instagram), `brands.name` not blank;
- `drafts (topic_id, brand_id)` → `topics (id, brand_id)` on delete cascade, so a draft's topic belongs to its brand;
- `profiles.id` → `auth.users` and every `owner_id` → `profiles` on delete cascade; a profile row is created by trigger on sign-up;
- helpers `current_app_role()`, `is_admin()`; topic embeddings come in spec 004 (`topic_embeddings`).

Spec 002 slice 4 (`20261222130000_jobs_usage_ledger.sql`):
- `jobs` + `brand_id`, `updated_at`, checks on `kind` (scout, research, write, image, video, publish, example) and `status` (queued, running, succeeded, failed, cancelled); `(brand_id, owner_id)` → `brands (id, owner_id)`;
- `usage_events` + `owner_id`, `coins`; `provider`, `model`, `units` not null; `(job_id, owner_id)` → `jobs (id, owner_id)`;
- `coin_ledger`: `owner_id` not null, sign checked per kind, one hold / charge / release per job, append-only trigger (DELETE allowed only after the owner's profile is gone), writes only through `coin_grant`, `coin_hold`, `coin_charge`, `coin_release` (errors: `P0001` with message `insufficient_coins`, `invalid_coins`, `owner_not_found`, `job_not_found`, `no_hold`, `coin_ledger_append_only`);
- `brands` + `unique (id, owner_id)`.

Spec 004 slice 1 (`20261223100000_topic_scout.sql`):
- `topics.job_id` → `jobs` on delete set null (+ index): the scout run that found the topic;
- `topic_embeddings (topic_id, brand_id, provider, model, embedding vector, created_at)`, primary key `(topic_id, provider)`; `provider` in (voyage, supabase_gte) with `vector_dims` checked per provider (512 / 384); `(topic_id, brand_id)` → `topics (id, brand_id)` on delete cascade; partial HNSW cosine index per provider on the cast (`embedding::vector(512)` / `::vector(384)`); RLS: read through the brand (admins all), writes service role only, anon nothing;
- `match_brand_topics(p_brand, p_provider, p_embedding, p_threshold, p_limit = 5)` → `(topic_id, similarity)`, cosine similarity ≥ threshold, most similar first, at most 100 rows; service role only; errors `P0001` `invalid_provider`, `invalid_dimensions`;
- `scout_schedules` + `run_hour smallint` (0–23, null = hour from `cron`), `timezone text not null default 'UTC'` (IANA, not blank), `dedupe text not null default 'voyage'` in (basic, voyage, supabase_gte);
- `jobs.result jsonb`: scout run stats (`scoutRunStatsSchema` in `src/features/scout/run-stats.ts`).

Spec 006 slice 1 (`20261223120000_one_scout_run_per_brand.sql`):
- partial unique index `jobs_one_active_scout_per_brand` on `jobs (brand_id) where kind = 'scout' and status in ('queued', 'running')`: at most one active scout run per brand. A second insert fails with `23505` (`isActiveScoutConflict()` in `src/lib/db/jobs.ts`; Search now shows "A search is already running for this brand."). Before creating a run, Search now and the hourly dispatcher mark a queued / running job unchanged for ≥ 15 min as `failed` with error `stuck` (`failStuckScoutJob()`, only while it is still active and stale). The migration first fails older duplicate active scout jobs (`stuck: superseded by a newer run`) so the index can be built;
- trigger `topics_guard_used_status` (before insert / update of `status` on `topics`): the `authenticated` role may not insert a `used` topic or move a topic into or out of `used` (`42501`, message `topic_status_used`); owners triage `new ↔ saved ↔ skipped` through `topics_update_own`, `used` is set by writers (service role, 007+). EXECUTE on the function is revoked from users; the trigger still fires for them (tests in `src/lib/db/topics-inbox.test.ts`).

Schedule run times (spec 004 slice 5, `src/features/scout/schedule-time.ts`):
- a running schedule = cadence (`daily_0700` = daily, `every_12h`, `every_6h`; the `daily_0700` key is kept for compatibility, its hour comes from `run_hour`) + `run_hour` + `timezone`; 12 h / 6 h start at the run hour (12 h at 09 → 09:00 and 21:00);
- `cron` is written as `scheduleCron()` in the **local hours of `timezone`, not UTC** (e.g. `0 9,21 * * *`) and is documentation only; the hourly dispatcher never parses it as a cron, it reads the cadence from it and the hours from `run_hour`;
- rows saved before 004 keep a preset cron (`0 7 * * *`, `0 */12 * * *`, `0 */6 * * *`), `run_hour` null and `UTC`: the run hour is read from the cron (7 / 0 / 0), so they run exactly as before;
- DST: a repeated local hour (fall-back) runs once; a missing one (spring-forward) runs at the next local hour; half-hour zones (e.g. Asia/Kolkata) run at HH:30 local.

RLS: users see only rows where `owner_id = auth.uid()` (via brand); `admin`/`super_admin` see all.
