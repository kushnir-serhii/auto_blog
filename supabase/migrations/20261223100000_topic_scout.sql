-- 004 slice 1: topic scout schema.
-- topics.job_id (link a topic to its scout run), topic_embeddings (one vector per topic and embedding
-- provider, for dedupe), match_brand_topics() (similarity lookup, service role only), run time /
-- time zone / dedupe strategy on scout_schedules, and jobs.result (run stats).
-- Writes to topic_embeddings and calls to match_brand_topics happen only through the service role
-- (Trigger.dev tasks). Owners read their own embeddings through the brand, admins read all; anon nothing.

-- Topics: link to the run that found them ---------------------------------------------------------
-- Deleting a job keeps its topics (job_id = null). Deleting a brand keeps its jobs (002), so this
-- only matters for jobs deleted with their owner, which cascades to the topics anyway.

alter table public.topics
  add column job_id uuid references public.jobs (id) on delete set null;

create index topics_job_id_idx on public.topics (job_id);

-- Topic embeddings --------------------------------------------------------------------------------
-- One row per (topic, provider), so switching a brand's dedupe strategy keeps both histories.
-- The vector column has no fixed size (providers differ); the check pins it per provider and the
-- partial HNSW indexes work on the fixed-size cast.

create table public.topic_embeddings (
  topic_id uuid not null,
  brand_id uuid not null references public.brands (id) on delete cascade,
  provider text not null check (provider in ('voyage', 'supabase_gte')),
  model text not null check (length(trim(model)) > 0),
  embedding extensions.vector not null,
  created_at timestamptz not null default now(),
  primary key (topic_id, provider),
  -- The embedding's brand is its topic's brand.
  foreign key (topic_id, brand_id) references public.topics (id, brand_id) on delete cascade,
  constraint topic_embeddings_dims_by_provider check (
    extensions.vector_dims(embedding) = case provider when 'voyage' then 512 when 'supabase_gte' then 384 end
  )
);

-- The primary key (topic_id leads) covers the topic foreign key; this one covers brand_id.
create index topic_embeddings_brand_id_provider_idx on public.topic_embeddings (brand_id, provider);

create index topic_embeddings_voyage_hnsw_idx on public.topic_embeddings
  using hnsw ((embedding::extensions.vector(512)) extensions.vector_cosine_ops)
  where provider = 'voyage';

create index topic_embeddings_supabase_gte_hnsw_idx on public.topic_embeddings
  using hnsw ((embedding::extensions.vector(384)) extensions.vector_cosine_ops)
  where provider = 'supabase_gte';

revoke all on table public.topic_embeddings from anon;
revoke insert, update, delete, truncate on table public.topic_embeddings from authenticated;

alter table public.topic_embeddings enable row level security;

create policy topic_embeddings_select on public.topic_embeddings
  for select to authenticated
  using (
    exists (select 1 from public.brands b where b.id = brand_id and b.owner_id = (select auth.uid()))
    or (select public.is_admin())
  );

-- Similarity lookup -------------------------------------------------------------------------------
-- Past topics of one brand whose embedding (same provider) has cosine similarity >= p_threshold with
-- p_embedding, most similar first, at most p_limit (1-100) rows. One branch per provider so the query
-- uses that provider's partial HNSW index. Iterative index scans (pgvector 0.8) keep scanning until
-- enough rows pass the brand filter. Errors (P0001): invalid_provider, invalid_dimensions.
-- security invoker: only the service role may execute it, and it bypasses RLS anyway.

create function public.match_brand_topics(
  p_brand uuid,
  p_provider text,
  p_embedding extensions.vector,
  p_threshold float,
  p_limit int default 5
)
returns table (topic_id uuid, similarity float)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_limit int := least(greatest(coalesce(p_limit, 5), 1), 100);
  v_dims int;
begin
  if p_provider = 'voyage' then
    v_dims := 512;
  elsif p_provider = 'supabase_gte' then
    v_dims := 384;
  else
    raise exception using errcode = 'P0001', message = 'invalid_provider';
  end if;

  if p_embedding is null or extensions.vector_dims(p_embedding) <> v_dims then
    raise exception using
      errcode = 'P0001',
      message = 'invalid_dimensions',
      detail = format('%s needs %s dims', p_provider, v_dims);
  end if;

  perform set_config('hnsw.iterative_scan', 'relaxed_order', true);

  if p_provider = 'voyage' then
    return query
      select m.topic_id, m.similarity
      from (
        select e.topic_id,
          1 - ((e.embedding::extensions.vector(512))
            operator(extensions.<=>) (p_embedding::extensions.vector(512))) as similarity
        from public.topic_embeddings e
        where e.provider = 'voyage' and e.brand_id = p_brand
        order by (e.embedding::extensions.vector(512))
          operator(extensions.<=>) (p_embedding::extensions.vector(512))
        limit v_limit
      ) m
      where m.similarity >= p_threshold
      order by m.similarity desc;
  else
    return query
      select m.topic_id, m.similarity
      from (
        select e.topic_id,
          1 - ((e.embedding::extensions.vector(384))
            operator(extensions.<=>) (p_embedding::extensions.vector(384))) as similarity
        from public.topic_embeddings e
        where e.provider = 'supabase_gte' and e.brand_id = p_brand
        order by (e.embedding::extensions.vector(384))
          operator(extensions.<=>) (p_embedding::extensions.vector(384))
        limit v_limit
      ) m
      where m.similarity >= p_threshold
      order by m.similarity desc;
  end if;
end;
$$;

revoke execute on function public.match_brand_topics(uuid, text, extensions.vector, float, int)
  from public, anon, authenticated;
grant execute on function public.match_brand_topics(uuid, text, extensions.vector, float, int) to service_role;

-- Scout schedules: run time, time zone, dedupe strategy -----------------------------------------------
-- run_hour null = take the hour from the stored cron (rows from 003). timezone is an IANA name,
-- validated in the app. Defaults cover create_brand() (003), which is left unchanged.

alter table public.scout_schedules
  add column run_hour smallint check (run_hour between 0 and 23),
  add column timezone text not null default 'UTC' check (length(trim(timezone)) > 0),
  add column dedupe text not null default 'voyage' check (dedupe in ('basic', 'voyage', 'supabase_gte'));

-- Jobs: run stats ---------------------------------------------------------------------------------
-- Scout: src/features/scout/run-stats.ts (scoutRunStatsSchema). Other kinds may store their own shape.

alter table public.jobs add column result jsonb;
