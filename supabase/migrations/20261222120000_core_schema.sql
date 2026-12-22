-- 002 slice 1: identity and content schema.
-- Enums, profiles (+ sign-up trigger), role helpers, brands and their content tables, telegram_links.
-- RLS is on for every table: owners see and write their own rows (directly or through brands.owner_id),
-- admin / super_admin read all. anon gets no table privileges at all.
-- jobs, usage_events, coin_ledger and coin_balances come in the slice 4 migration.

-- Extensions -----------------------------------------------------------------------------------------

-- pgvector for topic dedupe; the topics.embedding column is added in spec 004.
create extension if not exists vector with schema extensions;

-- Enums ----------------------------------------------------------------------------------------------

create type public.app_role as enum ('super_admin', 'admin', 'user');
create type public.module_key as enum (
  'deep_research', 'blog_writer', 'ig_post', 'image_gen', 'video_gen', 'threads_post'
);
create type public.draft_status as enum (
  'generating', 'pending_review', 'approved', 'rejected', 'published', 'failed'
);
-- Used by coin_ledger (slice 4).
create type public.ledger_kind as enum ('topup', 'hold', 'charge', 'refund', 'release', 'grant');

-- Profiles -------------------------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role not null default 'user',
  display_name text,
  created_at timestamptz not null default now()
);

-- Every new auth user gets a 'user' profile. Promotion to admin / super_admin happens only through the
-- service role or SQL (pnpm db:owner locally, an SQL snippet in production).
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''));
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Role helpers ---------------------------------------------------------------------------------------
-- security definer so policies can read the caller's role without recursing into profiles RLS.

create function public.current_app_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = (select auth.uid());
$$;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.role in ('admin', 'super_admin') from public.profiles p where p.id = (select auth.uid())),
    false
  );
$$;

revoke execute on function public.current_app_role() from public, anon;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.current_app_role() to authenticated, service_role;
grant execute on function public.is_admin() to authenticated, service_role;

-- Brands ---------------------------------------------------------------------------------------------

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  niche_prompt text not null,
  voice_prompt text,
  languages text[] not null default '{en}',
  created_at timestamptz not null default now()
);

create index brands_owner_id_idx on public.brands (owner_id);

create table public.brand_modules (
  brand_id uuid not null references public.brands (id) on delete cascade,
  module public.module_key not null,
  enabled boolean not null default false,
  config jsonb not null default '{}',
  created_at timestamptz not null default now(),
  primary key (brand_id, module)
);
-- brand_id lookups use the primary key (brand_id leads).

create table public.scout_schedules (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands (id) on delete cascade,
  cron text not null,
  sources jsonb not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index scout_schedules_brand_id_idx on public.scout_schedules (brand_id);

create table public.topics (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands (id) on delete cascade,
  title text not null,
  angle text,
  sources jsonb not null default '[]',
  score numeric,
  status text not null default 'new' check (status in ('new', 'saved', 'skipped', 'used')),
  created_at timestamptz not null default now(),
  -- Target of the drafts (topic_id, brand_id) foreign key: a draft's topic must belong to its brand.
  unique (id, brand_id)
);

-- Covers brand_id FK lookups and the "latest topics for a brand" query.
create index topics_brand_id_created_at_idx on public.topics (brand_id, created_at desc);

create table public.drafts (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null,
  brand_id uuid not null references public.brands (id) on delete cascade,
  channel text not null check (channel in ('blog', 'instagram')),
  content jsonb not null,
  media jsonb not null default '[]',
  status public.draft_status not null default 'generating',
  published_ref text,
  created_at timestamptz not null default now(),
  foreign key (topic_id, brand_id) references public.topics (id, brand_id) on delete cascade
);

create index drafts_brand_id_idx on public.drafts (brand_id);
create index drafts_topic_id_brand_id_idx on public.drafts (topic_id, brand_id);

-- Telegram -------------------------------------------------------------------------------------------

create table public.telegram_links (
  owner_id uuid primary key references public.profiles (id) on delete cascade,
  chat_id bigint not null,
  linked_at timestamptz not null default now()
);

-- Grants ---------------------------------------------------------------------------------------------
-- Supabase defaults give anon / authenticated full table privileges, filtered by RLS.
-- anon never reads app data, so it gets nothing. Writes to profiles / telegram_links are narrowed further.

revoke all on table
  public.profiles, public.brands, public.brand_modules, public.scout_schedules,
  public.topics, public.drafts, public.telegram_links
from anon;

-- Profiles: rows are created by the trigger only; a user may change display_name, never role.
revoke insert, update, delete, truncate on table public.profiles from authenticated;
grant update (display_name) on table public.profiles to authenticated;

-- Telegram links are written only by the webhook (service role); owners can read and unlink.
revoke insert, update, truncate on table public.telegram_links from authenticated;

-- RLS ------------------------------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.brands enable row level security;
alter table public.brand_modules enable row level security;
alter table public.scout_schedules enable row level security;
alter table public.topics enable row level security;
alter table public.drafts enable row level security;
alter table public.telegram_links enable row level security;

-- profiles
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- brands
create policy brands_select on public.brands
  for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));

create policy brands_insert_own on public.brands
  for insert to authenticated
  with check (owner_id = (select auth.uid()));

create policy brands_update_own on public.brands
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy brands_delete_own on public.brands
  for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Brand-scoped tables: access through brands.owner_id.
-- brand_modules
create policy brand_modules_select on public.brand_modules
  for select to authenticated
  using (
    exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid()))
    or (select public.is_admin())
  );

create policy brand_modules_insert_own on public.brand_modules
  for insert to authenticated
  with check (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())));

create policy brand_modules_update_own on public.brand_modules
  for update to authenticated
  using (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())));

create policy brand_modules_delete_own on public.brand_modules
  for delete to authenticated
  using (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())));

-- scout_schedules
create policy scout_schedules_select on public.scout_schedules
  for select to authenticated
  using (
    exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid()))
    or (select public.is_admin())
  );

create policy scout_schedules_insert_own on public.scout_schedules
  for insert to authenticated
  with check (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())));

create policy scout_schedules_update_own on public.scout_schedules
  for update to authenticated
  using (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())));

create policy scout_schedules_delete_own on public.scout_schedules
  for delete to authenticated
  using (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())));

-- topics
create policy topics_select on public.topics
  for select to authenticated
  using (
    exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid()))
    or (select public.is_admin())
  );

create policy topics_insert_own on public.topics
  for insert to authenticated
  with check (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())));

create policy topics_update_own on public.topics
  for update to authenticated
  using (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())));

create policy topics_delete_own on public.topics
  for delete to authenticated
  using (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())));

-- drafts
create policy drafts_select on public.drafts
  for select to authenticated
  using (
    exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid()))
    or (select public.is_admin())
  );

create policy drafts_insert_own on public.drafts
  for insert to authenticated
  with check (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())));

create policy drafts_update_own on public.drafts
  for update to authenticated
  using (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())));

create policy drafts_delete_own on public.drafts
  for delete to authenticated
  using (exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid())));

-- telegram_links
create policy telegram_links_select on public.telegram_links
  for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));

create policy telegram_links_delete_own on public.telegram_links
  for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Test / ops helper ----------------------------------------------------------------------------------
-- RLS status of every public table; used by the RLS test suite. Service role only.

create function public.rls_status()
returns table (table_name text, rls_enabled boolean)
language sql
stable
set search_path = ''
as $$
  select t.tablename::text, t.rowsecurity
  from pg_catalog.pg_tables t
  where t.schemaname = 'public'
  order by t.tablename;
$$;

revoke execute on function public.rls_status() from public, anon, authenticated;
grant execute on function public.rls_status() to service_role;
