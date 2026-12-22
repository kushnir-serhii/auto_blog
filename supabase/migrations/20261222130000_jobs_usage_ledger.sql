-- 002 slice 4: jobs, usage events and the append-only coin ledger.
-- Writes happen only through the service role (jobs, usage_events) or the coin_* functions
-- (coin_ledger). Owners read their own rows, admin / super_admin read all. anon gets nothing.
--
-- Coin function errors: `raise exception using errcode = 'P0001'` with a machine-readable message
-- (PostgREST returns it as { code: 'P0001', message }):
--   insufficient_coins  coin_hold: balance < requested coins (never for super_admin)
--   invalid_coins       hold / grant need coins > 0; charge needs coins >= 0
--   owner_not_found     coin_hold / coin_grant: no profile for p_owner
--   job_not_found       coin_hold: no job with that id for p_owner; coin_charge / coin_release: no job
--   no_hold             coin_charge: the job has no hold to settle
--   coin_ledger_append_only  any UPDATE / DELETE / TRUNCATE on coin_ledger
-- Idempotency (task retries are safe):
--   coin_hold    one hold per job; a repeat call returns the existing hold's id and inserts nothing
--   coin_charge  settles once per job; returns true when it settled, false when already settled
--   coin_release returns true when it released, false when there was no hold or it was already settled

-- Brands: target of the jobs (brand_id, owner_id) foreign key, so a job's brand belongs to its owner.
alter table public.brands add constraint brands_id_owner_id_key unique (id, owner_id);

-- updated_at helper ----------------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- Jobs -----------------------------------------------------------------------------------------------

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  brand_id uuid,
  kind text not null check (kind in ('scout', 'research', 'write', 'image', 'video', 'publish', 'example')),
  ref_id uuid,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  est_coins int check (est_coins >= 0),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Deleting a brand keeps its jobs (and their usage history) with brand_id = null.
  foreign key (brand_id, owner_id) references public.brands (id, owner_id) on delete set null (brand_id),
  -- Target of the usage_events / coin_ledger (job_id, owner_id) foreign keys.
  unique (id, owner_id)
);

create index jobs_owner_id_created_at_idx on public.jobs (owner_id, created_at desc);
create index jobs_brand_id_owner_id_idx on public.jobs (brand_id, owner_id);

create trigger jobs_set_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

-- Usage events ---------------------------------------------------------------------------------------
-- Real provider cost of every paid call. owner_id is denormalised (RLS + Usage page queries) and
-- kept consistent with the job by the composite foreign key.

create table public.usage_events (
  id bigserial primary key,
  job_id uuid not null,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  provider text not null,
  model text not null,
  units jsonb not null default '{}',
  cost_usd numeric(10, 5) not null check (cost_usd >= 0),
  coins int not null default 0 check (coins >= 0),
  created_at timestamptz not null default now(),
  foreign key (job_id, owner_id) references public.jobs (id, owner_id) on delete cascade
);

create index usage_events_owner_id_created_at_idx on public.usage_events (owner_id, created_at desc);
create index usage_events_job_id_owner_id_idx on public.usage_events (job_id, owner_id);

-- Coin ledger ----------------------------------------------------------------------------------------
-- Append-only. Sign by kind: + topup / grant / refund / release, − hold / charge.

create table public.coin_ledger (
  id bigserial primary key,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  kind public.ledger_kind not null,
  coins int not null,
  job_id uuid,
  note text,
  created_at timestamptz not null default now(),
  constraint coin_ledger_sign_by_kind check (
    (kind in ('topup', 'grant', 'refund', 'release') and coins > 0)
    or (kind in ('hold', 'charge') and coins < 0)
  ),
  constraint coin_ledger_job_kinds check (kind not in ('hold', 'charge', 'release') or job_id is not null),
  foreign key (job_id, owner_id) references public.jobs (id, owner_id)
);

create index coin_ledger_owner_id_created_at_idx on public.coin_ledger (owner_id, created_at desc);
create index coin_ledger_job_id_owner_id_idx on public.coin_ledger (job_id, owner_id);
-- At most one hold, one charge and one release per job (backs the functions' idempotency).
create unique index coin_ledger_one_hold_per_job on public.coin_ledger (job_id) where kind = 'hold';
create unique index coin_ledger_one_charge_per_job on public.coin_ledger (job_id) where kind = 'charge';
create unique index coin_ledger_one_release_per_job on public.coin_ledger (job_id) where kind = 'release';

-- Blocks UPDATE / DELETE / TRUNCATE for every role, including service_role and postgres.
-- The one exception: rows removed by the cascade from deleting their owner's profile (account
-- deletion); by then the profile row is gone, which a direct DELETE can't fake.
create function public.coin_ledger_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from public.profiles p where p.id = old.owner_id) then
    return old;
  end if;
  raise exception using
    errcode = 'P0001',
    message = 'coin_ledger_append_only',
    detail = format('%s on coin_ledger is not allowed', tg_op);
end;
$$;

revoke execute on function public.coin_ledger_append_only() from public, anon, authenticated;

create trigger coin_ledger_no_update_delete
  before update or delete on public.coin_ledger
  for each row execute function public.coin_ledger_append_only();

create trigger coin_ledger_no_truncate
  before truncate on public.coin_ledger
  for each statement execute function public.coin_ledger_append_only();

-- Balance per owner. security_invoker: callers see only the ledger rows RLS lets them read.
create view public.coin_balances
with (security_invoker = true)
as
  select l.owner_id, sum(l.coins)::bigint as balance
  from public.coin_ledger l
  group by l.owner_id;

-- Grants ---------------------------------------------------------------------------------------------

revoke all on table public.jobs, public.usage_events, public.coin_ledger, public.coin_balances from anon;

-- Authenticated users only read (RLS filters rows); every write goes through the service role.
revoke insert, update, delete, truncate on table public.jobs, public.usage_events, public.coin_ledger
from authenticated;
revoke insert, update, delete, truncate, references, trigger on table public.coin_balances from authenticated;

-- The ledger is written only by the coin_* functions below (security definer), never directly.
revoke insert, update, delete, truncate on table public.coin_ledger from service_role;

revoke all on sequence public.usage_events_id_seq, public.coin_ledger_id_seq from anon, authenticated;
revoke all on sequence public.coin_ledger_id_seq from service_role;

-- RLS ------------------------------------------------------------------------------------------------

alter table public.jobs enable row level security;
alter table public.usage_events enable row level security;
alter table public.coin_ledger enable row level security;

create policy jobs_select on public.jobs
  for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));

create policy usage_events_select on public.usage_events
  for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));

create policy coin_ledger_select on public.coin_ledger
  for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));

-- Coin functions -------------------------------------------------------------------------------------
-- security definer (run as the table owner, so they can insert into coin_ledger), service role only.
-- Each locks the owner's profile row `for update` first, so concurrent calls for the same owner
-- run one after another and can't overdraw.

create function public.coin_grant(p_owner uuid, p_coins int, p_note text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  if p_coins is null or p_coins <= 0 then
    raise exception using errcode = 'P0001', message = 'invalid_coins', detail = 'grant needs coins > 0';
  end if;

  perform 1 from public.profiles p where p.id = p_owner for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'owner_not_found';
  end if;

  insert into public.coin_ledger (owner_id, kind, coins, note)
  values (p_owner, 'grant', p_coins, p_note)
  returning id into v_id;
  return v_id;
end;
$$;

create function public.coin_hold(p_owner uuid, p_job uuid, p_coins int)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
  v_balance bigint;
  v_id bigint;
begin
  if p_coins is null or p_coins <= 0 then
    raise exception using errcode = 'P0001', message = 'invalid_coins', detail = 'hold needs coins > 0';
  end if;

  select p.role into v_role from public.profiles p where p.id = p_owner for update;
  if not found then
    raise exception using errcode = 'P0001', message = 'owner_not_found';
  end if;

  perform 1 from public.jobs j where j.id = p_job and j.owner_id = p_owner;
  if not found then
    raise exception using errcode = 'P0001', message = 'job_not_found';
  end if;

  -- Idempotent: a retried task gets the existing hold back.
  select l.id into v_id from public.coin_ledger l where l.job_id = p_job and l.kind = 'hold';
  if found then
    return v_id;
  end if;

  if v_role <> 'super_admin' then
    select coalesce(sum(l.coins), 0) into v_balance from public.coin_ledger l where l.owner_id = p_owner;
    if v_balance < p_coins then
      raise exception using
        errcode = 'P0001',
        message = 'insufficient_coins',
        detail = format('balance %s, needed %s', v_balance, p_coins);
    end if;
  end if;

  insert into public.coin_ledger (owner_id, kind, coins, job_id)
  values (p_owner, 'hold', -p_coins, p_job)
  returning id into v_id;
  return v_id;
end;
$$;

-- Settles a job: −charge for the actual coins (skipped when 0) and +release reversing the hold,
-- so the job's net is −p_coins. The actual may exceed the hold (the call already ran).
create function public.coin_charge(p_job uuid, p_coins int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_hold int;
begin
  if p_coins is null or p_coins < 0 then
    raise exception using errcode = 'P0001', message = 'invalid_coins', detail = 'charge needs coins >= 0';
  end if;

  select j.owner_id into v_owner from public.jobs j where j.id = p_job;
  if not found then
    raise exception using errcode = 'P0001', message = 'job_not_found';
  end if;

  perform 1 from public.profiles p where p.id = v_owner for update;

  select l.coins into v_hold from public.coin_ledger l where l.job_id = p_job and l.kind = 'hold';
  if not found then
    raise exception using errcode = 'P0001', message = 'no_hold';
  end if;

  if exists (select 1 from public.coin_ledger l where l.job_id = p_job and l.kind = 'release') then
    return false;
  end if;

  if p_coins > 0 then
    insert into public.coin_ledger (owner_id, kind, coins, job_id)
    values (v_owner, 'charge', -p_coins, p_job);
  end if;

  insert into public.coin_ledger (owner_id, kind, coins, job_id)
  values (v_owner, 'release', -v_hold, p_job);
  return true;
end;
$$;

-- Reverses an outstanding hold without a charge (failed / cancelled job).
create function public.coin_release(p_job uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_hold int;
begin
  select j.owner_id into v_owner from public.jobs j where j.id = p_job;
  if not found then
    raise exception using errcode = 'P0001', message = 'job_not_found';
  end if;

  perform 1 from public.profiles p where p.id = v_owner for update;

  select l.coins into v_hold from public.coin_ledger l where l.job_id = p_job and l.kind = 'hold';
  if not found then
    return false;
  end if;

  if exists (select 1 from public.coin_ledger l where l.job_id = p_job and l.kind = 'release') then
    return false;
  end if;

  insert into public.coin_ledger (owner_id, kind, coins, job_id)
  values (v_owner, 'release', -v_hold, p_job);
  return true;
end;
$$;

revoke execute on function public.coin_grant(uuid, int, text) from public, anon, authenticated;
revoke execute on function public.coin_hold(uuid, uuid, int) from public, anon, authenticated;
revoke execute on function public.coin_charge(uuid, int) from public, anon, authenticated;
revoke execute on function public.coin_release(uuid) from public, anon, authenticated;
grant execute on function public.coin_grant(uuid, int, text) to service_role;
grant execute on function public.coin_hold(uuid, uuid, int) to service_role;
grant execute on function public.coin_charge(uuid, int) to service_role;
grant execute on function public.coin_release(uuid) to service_role;
