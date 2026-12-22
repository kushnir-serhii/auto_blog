-- 003 slice 1: create a brand with every module off and an inactive, empty scout schedule in one
-- transaction, so a failed step never leaves a brand without its module rows or schedule.
-- SECURITY INVOKER: runs as the caller, so the brands / brand_modules / scout_schedules RLS insert
-- policies apply and owner_id is always the signed-in user (auth.uid()). Input is validated in the
-- app (src/features/brands/schemas.ts) before the call; an empty voice prompt is stored as null.
-- The schedule's cron '0 7 * * *' is the placeholder for the "manual" preset (active = false);
-- it must match MANUAL_PLACEHOLDER_CRON in src/features/brands/schemas.ts.

create function public.create_brand(
  p_name text,
  p_niche_prompt text,
  p_voice_prompt text,
  p_languages text[]
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_brand_id uuid;
begin
  insert into public.brands (owner_id, name, niche_prompt, voice_prompt, languages)
  values ((select auth.uid()), p_name, p_niche_prompt, nullif(trim(p_voice_prompt), ''), p_languages)
  returning id into v_brand_id;

  insert into public.brand_modules (brand_id, module, enabled)
  select v_brand_id, m.module, false
  from unnest(enum_range(null::public.module_key)) as m (module);

  insert into public.scout_schedules (brand_id, cron, sources, active)
  values (v_brand_id, '0 7 * * *', '{"rss": [], "subreddits": [], "queries": []}'::jsonb, false);

  return v_brand_id;
end;
$$;

revoke execute on function public.create_brand(text, text, text, text[]) from public, anon;
grant execute on function public.create_brand(text, text, text, text[]) to authenticated;
