-- 006 slice 1: one scout run per brand, and `used` topics are set by writers only.
-- 1. At most one queued / running scout job per brand (partial unique index). Code that finds a stuck
--    job (no progress for 15 minutes) marks it failed before starting a new one; a concurrent start
--    fails with 23505 on jobs_one_active_scout_per_brand and is reported as "already running".
-- 2. Owners triage topics new / saved / skipped through topics_update_own; `used` is set (and left)
--    only by the service role (writers, 007+). RLS can't compare old and new rows, so a trigger does.

-- Jobs: one active scout run per brand ------------------------------------------------------------
-- Stray duplicates (e.g. from before this migration) would block the index: keep the newest active
-- scout job of each brand and fail the others.

update public.jobs j
set status = 'failed',
    error = 'stuck: superseded by a newer run'
where j.kind = 'scout'
  and j.status in ('queued', 'running')
  and j.brand_id is not null
  and exists (
    select 1
    from public.jobs newer
    where newer.brand_id = j.brand_id
      and newer.kind = 'scout'
      and newer.status in ('queued', 'running')
      and (newer.created_at, newer.id) > (j.created_at, j.id)
  );

create unique index jobs_one_active_scout_per_brand on public.jobs (brand_id)
  where kind = 'scout' and status in ('queued', 'running');

-- Topics: `used` only through the service role ----------------------------------------------------
-- Signed-in users (role `authenticated`) may not insert a `used` topic, move a topic to `used` or move
-- one out of it. The service role (and migrations) are not affected. Error 42501 `topic_status_used`.

create function public.topics_guard_used_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and (
    (tg_op = 'INSERT' and new.status = 'used')
    or (tg_op = 'UPDATE' and new.status is distinct from old.status and 'used' in (new.status, old.status))
  ) then
    raise exception using errcode = '42501', message = 'topic_status_used';
  end if;
  return new;
end;
$$;

revoke execute on function public.topics_guard_used_status() from public, anon, authenticated;

create trigger topics_guard_used_status
  before insert or update of status on public.topics
  for each row execute function public.topics_guard_used_status();
