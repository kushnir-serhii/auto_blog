-- 003 slice 1: one scout schedule per brand (MVP) and a non-blank cron.
-- The unique constraint also lets the app upsert a schedule on brand_id and makes PostgREST embed
-- `scout_schedules` in a brand as a single object.

alter table public.scout_schedules
  add constraint scout_schedules_brand_id_key unique (brand_id);

alter table public.scout_schedules
  add constraint scout_schedules_cron_not_blank check (length(trim(cron)) > 0);

-- The unique index covers brand_id lookups; the plain index from the core schema is redundant.
drop index if exists public.scout_schedules_brand_id_idx;
