-- 007 slice 1: drafts data layer for the blog writer.
-- 1. drafts gets owner_id (kept equal to the brand's owner by a composite foreign key), job_id,
--    updated_at, published_at, error and topic_status_before (what the topic was before a draft used it).
-- 2. One live blog draft per topic (partial unique index).
-- 3. Who may change what:
--    - writers and the publisher (service role) create drafts and set generating / pending_review /
--      failed / published;
--    - owners (role `authenticated`) may only move pending_review → approved, approved → pending_review
--      (unapprove), and edit `content` while the draft is pending_review. Columns other than status and
--      content are not updatable by them; they can't insert or delete drafts.
--    - Reject goes through reject_draft() (SECURITY DEFINER): it checks ownership and flips the draft
--      to rejected and its topic from used back to saved in one transaction (topics.used is service-role
--      only since 006, so an owner's plain UPDATE could not do it).
--    RLS can't compare old and new rows, so a trigger enforces the moves (like topics_guard_used_status).

-- Columns -------------------------------------------------------------------------------------------

alter table public.drafts
  add column owner_id uuid references public.profiles (id) on delete cascade,
  add column job_id uuid references public.jobs (id) on delete set null,
  add column updated_at timestamptz not null default now(),
  add column published_at timestamptz,
  add column error text,
  add column topic_status_before text check (topic_status_before in ('new', 'saved', 'skipped'));

-- Backfill from the brand (no rows exist before 007, but stay safe), then require it.
update public.drafts d
set owner_id = b.owner_id
from public.brands b
where b.id = d.brand_id
  and d.owner_id is null;

alter table public.drafts alter column owner_id set not null;

-- A draft's owner is its brand's owner. The composite key replaces the plain brand_id key (one foreign
-- key to brands keeps PostgREST embeds unambiguous); both columns are not null, so it always applies.
alter table public.drafts drop constraint drafts_brand_id_fkey;
alter table public.drafts
  add constraint drafts_brand_id_owner_id_fkey
  foreign key (brand_id, owner_id) references public.brands (id, owner_id) on delete cascade;

create index drafts_brand_id_owner_id_idx on public.drafts (brand_id, owner_id);
create index drafts_job_id_idx on public.drafts (job_id);
-- Drafts queue: the owner's drafts by status, newest first.
create index drafts_owner_id_status_created_at_idx on public.drafts (owner_id, status, created_at desc);

create trigger drafts_set_updated_at
  before update on public.drafts
  for each row execute function public.set_updated_at();

-- One live blog draft per topic -------------------------------------------------------------------
-- Older duplicates (none expected) are marked failed first so the index can be built.

update public.drafts d
set status = 'failed',
    error = 'superseded by a newer draft'
where d.channel = 'blog'
  and d.status in ('generating', 'pending_review', 'approved')
  and exists (
    select 1
    from public.drafts newer
    where newer.topic_id = d.topic_id
      and newer.channel = 'blog'
      and newer.status in ('generating', 'pending_review', 'approved')
      and (newer.created_at, newer.id) > (d.created_at, d.id)
  );

create unique index drafts_one_live_blog_per_topic on public.drafts (topic_id)
  where channel = 'blog' and status in ('generating', 'pending_review', 'approved');

-- Grants ------------------------------------------------------------------------------------------
-- Owners read their drafts and change only status and content (guarded below). Drafts are created
-- by writers and removed with their brand / topic (cascade), never by an owner directly.

revoke insert, update, delete, truncate on table public.drafts from authenticated;
grant update (status, content) on table public.drafts to authenticated;

-- RLS ---------------------------------------------------------------------------------------------

drop policy drafts_select on public.drafts;
drop policy drafts_insert_own on public.drafts;
drop policy drafts_update_own on public.drafts;
drop policy drafts_delete_own on public.drafts;

create policy drafts_select on public.drafts
  for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_admin()));

create policy drafts_update_own on public.drafts
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- Status / content guard ----------------------------------------------------------------------------
-- For role `authenticated` only (the service role, SECURITY DEFINER functions and migrations run as
-- other roles). Errors are 42501 with message draft_status_move / draft_content_locked / draft_insert.

create function public.drafts_guard_owner_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    raise exception using errcode = '42501', message = 'draft_insert';
  end if;

  if new.status is distinct from old.status and not (
    (old.status = 'pending_review' and new.status = 'approved')
    or (old.status = 'approved' and new.status = 'pending_review')
  ) then
    raise exception using errcode = '42501', message = 'draft_status_move';
  end if;

  if new.content is distinct from old.content
    and not (old.status = 'pending_review' and new.status = 'pending_review') then
    raise exception using errcode = '42501', message = 'draft_content_locked';
  end if;

  return new;
end;
$$;

revoke execute on function public.drafts_guard_owner_changes() from public, anon, authenticated;

create trigger drafts_guard_owner_changes
  before insert or update on public.drafts
  for each row execute function public.drafts_guard_owner_changes();

-- Reject -------------------------------------------------------------------------------------------
-- The owner rejects a pending_review draft; its topic goes from used back to saved unless another
-- draft of the topic still needs it (generating / pending_review / approved / published).
-- Errors: P0002 draft_not_found (missing or someone else's), P0001 draft_status_move.

create function public.reject_draft(p_draft uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_draft public.drafts%rowtype;
begin
  select * into v_draft from public.drafts d where d.id = p_draft for update;
  if not found or v_draft.owner_id is distinct from (select auth.uid()) then
    raise exception using errcode = 'P0002', message = 'draft_not_found';
  end if;
  if v_draft.status <> 'pending_review' then
    raise exception using errcode = 'P0001', message = 'draft_status_move';
  end if;

  update public.drafts set status = 'rejected', error = null where id = p_draft;

  update public.topics t
  set status = 'saved'
  where t.id = v_draft.topic_id
    and t.status = 'used'
    and not exists (
      select 1
      from public.drafts other
      where other.topic_id = t.id
        and other.id <> p_draft
        and other.status in ('generating', 'pending_review', 'approved', 'published')
    );
end;
$$;

revoke execute on function public.reject_draft(uuid) from public, anon;
grant execute on function public.reject_draft(uuid) to authenticated;
