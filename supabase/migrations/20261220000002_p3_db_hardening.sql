-- P3 Database Hardening Migration (2026-12-20)
-- - P3-1: Narrow public.get_shared_mindmap(text) to explicit safe columns
--         (omit original_author_id, original_map_id, is_shared).
-- - P3-2: Add LEAST(..., 200) upper clamps to public.get_user_review_queue and
--         public.hybrid_search_user_concepts; bound per-node fan-out in
--         public.get_concept_subgraph and drop redundant lateral branch.
-- - P3-3: Idempotently schedule public.purge_old_verification_attempts() via
--         pg_cron when the pg_cron extension and cron schema are available.

-- =========================================================================
-- P3-1: Narrow public.get_shared_mindmap(text) return columns
-- =========================================================================
-- Changing return type from SETOF public.shared_mindmaps to TABLE(...) requires
-- dropping the existing function first.
drop function if exists public.get_shared_mindmap(text);

create function public.get_shared_mindmap(p_share_id text)
returns table (
  id text,
  content jsonb,
  shared_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select
    sm.id,
    sm.content,
    sm.shared_at,
    sm.updated_at
  from public.shared_mindmaps sm
  where sm.id = p_share_id
    and sm.is_shared = true
  limit 1;
$$;

revoke all on function public.get_shared_mindmap(text) from public;
grant execute on function public.get_shared_mindmap(text) to anon, authenticated, service_role;

-- =========================================================================
-- P3-2a: Upper-clamp p_limit on public.get_user_review_queue
-- =========================================================================
create or replace function public.get_user_review_queue(
    p_user_id uuid,
    p_as_of timestamptz default now(),
    p_limit integer default 20
)
returns table (
    concept_id uuid,
    concept_name text,
    canonical_key text,
    domain text,
    box_level integer,
    interval_days double precision,
    due_at timestamptz,
    last_reviewed_at timestamptz,
    mastery_score real,
    is_overdue boolean
) as $$
begin
    if coalesce(auth.role(), '') != 'service_role' and (auth.uid() is null or auth.uid() != p_user_id) then
        raise exception 'Unauthorized: Caller does not own the requested review queue';
    end if;

    return query
    select
        rs.concept_id,
        c.name as concept_name,
        c.canonical_key,
        c.domain,
        rs.box_level,
        rs.interval_days,
        rs.due_at,
        rs.last_reviewed_at,
        coalesce(um.mastery_score, 0.0::real) as mastery_score,
        (rs.due_at <= coalesce(p_as_of, now())) as is_overdue
    from public.review_schedules rs
    join public.concepts c on c.id = rs.concept_id and c.status != 'deleted'
    left join public.user_mastery um on um.concept_id = rs.concept_id and um.user_id = p_user_id
    where rs.user_id = p_user_id
      and rs.due_at <= coalesce(p_as_of, now())
    order by rs.due_at asc
    limit least(greatest(1, coalesce(p_limit, 20)), 200);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

revoke all on function public.get_user_review_queue(uuid, timestamptz, integer) from public, anon;
grant execute on function public.get_user_review_queue(uuid, timestamptz, integer) to authenticated, service_role;

-- =========================================================================
-- P3-2b: Upper-clamp p_limit on public.hybrid_search_user_concepts
-- =========================================================================
create or replace function public.hybrid_search_user_concepts(
    p_user_id uuid,
    p_query text,
    p_query_embedding vector(1536) default null,
    p_limit integer default 10,
    p_fts_weight double precision default 0.5,
    p_vector_weight double precision default 0.5
)
returns table (
    concept_id uuid,
    concept_name text,
    canonical_key text,
    domain text,
    description text,
    fts_rank real,
    similarity double precision,
    combined_score double precision
) as $$
declare
    v_clean_query text;
    v_tsquery tsquery;
    v_total_weight double precision;
begin
    if coalesce(auth.role(), '') != 'service_role' and (auth.uid() is null or auth.uid() != p_user_id) then
        raise exception 'Unauthorized: Caller does not own the requested search scope';
    end if;

    if p_fts_weight < 0.0 or p_vector_weight < 0.0 or (p_fts_weight + p_vector_weight) <= 0.0 then
        raise exception 'Invalid search weights: weights must be non-negative and sum to greater than 0';
    end if;

    v_total_weight := p_fts_weight + p_vector_weight;
    v_clean_query := trim(coalesce(p_query, ''));

    if length(v_clean_query) > 0 then
        v_tsquery := plainto_tsquery('english', v_clean_query);
    else
        v_tsquery := null;
    end if;

    return query
    with candidate_pool as (
        select
            c.id as cid,
            c.name as cname,
            c.canonical_key as ckey,
            c.domain as cdomain,
            c.description as cdesc,
            case
                when v_tsquery is not null and c.fts @@ v_tsquery then ts_rank_cd(c.fts, v_tsquery)
                else 0.0::real
            end as raw_fts_rank,
            case
                when p_query_embedding is not null and ce.embedding is not null then
                    greatest(0.0, least(1.0, 1.0 - (ce.embedding <=> p_query_embedding)))
                else 0.0::double precision
            end as raw_similarity
        from public.concepts c
        left join public.concept_embeddings ce on ce.concept_id = c.id and ce.user_id = p_user_id
        where c.status != 'deleted'
          and (
              (v_tsquery is not null and c.fts @@ v_tsquery)
              or (p_query_embedding is not null and ce.embedding is not null and (1.0 - (ce.embedding <=> p_query_embedding)) >= 0.3)
              or (v_tsquery is null and p_query_embedding is null)
          )
    ),
    stats as (
        select coalesce(max(raw_fts_rank), 0.0::real) as max_fts from candidate_pool
    ),
    scored_pool as (
        select
            cp.cid,
            cp.cname,
            cp.ckey,
            cp.cdomain,
            cp.cdesc,
            cp.raw_fts_rank,
            cp.raw_similarity,
            case
                when s.max_fts > 0.0::real then (cp.raw_fts_rank / s.max_fts)::double precision
                else 0.0::double precision
            end as norm_fts,
            cp.raw_similarity as norm_similarity
        from candidate_pool cp
        cross join stats s
    )
    select
        sp.cid as concept_id,
        sp.cname as concept_name,
        sp.ckey as canonical_key,
        sp.cdomain as domain,
        sp.cdesc as description,
        sp.raw_fts_rank as fts_rank,
        sp.raw_similarity as similarity,
        ((sp.norm_fts * p_fts_weight) + (sp.norm_similarity * p_vector_weight)) / v_total_weight as combined_score
    from scored_pool sp
    order by ((sp.norm_fts * p_fts_weight) + (sp.norm_similarity * p_vector_weight)) / v_total_weight desc
    limit least(greatest(1, coalesce(p_limit, 10)), 200);
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

revoke all on function public.hybrid_search_user_concepts(uuid, text, vector, integer, double precision, double precision) from public, anon;
grant execute on function public.hybrid_search_user_concepts(uuid, text, vector, integer, double precision, double precision) to authenticated, service_role;

-- =========================================================================
-- P3-2c: Bound recursion fan-out in public.get_concept_subgraph
-- =========================================================================
create or replace function public.get_concept_subgraph(
    p_user_id uuid,
    p_root_concept_id uuid,
    p_max_depth integer default 2,
    p_max_nodes integer default 50
)
returns jsonb as $$
declare
    v_max_depth integer;
    v_max_nodes integer;
    v_result jsonb;
begin
    if coalesce(auth.role(), '') != 'service_role' and (auth.uid() is null or auth.uid() != p_user_id) then
        raise exception 'Unauthorized: Caller does not own the requested concept subgraph';
    end if;

    v_max_depth := least(greatest(coalesce(p_max_depth, 2), 1), 5);
    v_max_nodes := least(greatest(coalesce(p_max_nodes, 50), 1), 100);

    if not exists (
        select 1 from public.concepts
        where id = p_root_concept_id
          and status != 'deleted'
    ) then
        return null;
    end if;

    with recursive graph_walk as (
        select
            c.id as concept_id,
            0 as depth,
            array[c.id] as path
        from public.concepts c
        where c.id = p_root_concept_id
          and c.status != 'deleted'

        union

        select
            neighbor.next_id as concept_id,
            gw.depth + 1 as depth,
            gw.path || neighbor.next_id as path
        from graph_walk gw
        join lateral (
            select next_id
            from (
                select e.target_concept_id as next_id
                from public.concept_edges e
                join public.concepts tc on tc.id = e.target_concept_id and tc.status != 'deleted'
                where e.user_id = p_user_id and e.source_concept_id = gw.concept_id

                union

                select e.source_concept_id as next_id
                from public.concept_edges e
                join public.concepts sc on sc.id = e.source_concept_id and sc.status != 'deleted'
                where e.user_id = p_user_id and e.target_concept_id = gw.concept_id
            ) deduped_neighbors
            order by next_id
            limit v_max_nodes
        ) neighbor on true
        where gw.depth < v_max_depth
          and not (neighbor.next_id = any(gw.path))
    ),
    unique_nodes as (
        select concept_id, min(depth) as depth
        from graph_walk
        group by concept_id
        order by min(depth) asc
        limit v_max_nodes
    ),
    node_payload as (
        select
            un.concept_id,
            un.depth,
            c.name,
            c.canonical_key,
            c.domain,
            c.description,
            um.mastery_score as mastery_score
        from unique_nodes un
        join public.concepts c on c.id = un.concept_id
        left join public.user_mastery um on um.concept_id = un.concept_id and um.user_id = p_user_id
    ),
    edge_payload as (
        select distinct
            e.id,
            e.source_concept_id,
            e.target_concept_id,
            e.relation_type,
            e.weight,
            e.metadata
        from public.concept_edges e
        join unique_nodes un1 on un1.concept_id = e.source_concept_id
        join unique_nodes un2 on un2.concept_id = e.target_concept_id
        where e.user_id = p_user_id
    )
    select jsonb_build_object(
        'root_concept_id', p_root_concept_id,
        'nodes', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', np.concept_id,
                'name', np.name,
                'canonical_key', np.canonical_key,
                'domain', np.domain,
                'description', np.description,
                'depth', np.depth,
                'mastery_score', coalesce(np.mastery_score, 0.0)
            ) order by np.depth asc, np.name asc)
            from node_payload np
        ), '[]'::jsonb),
        'edges', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', ep.id,
                'source_concept_id', ep.source_concept_id,
                'target_concept_id', ep.target_concept_id,
                'relation_type', ep.relation_type,
                'weight', ep.weight,
                'metadata', ep.metadata
            ))
            from edge_payload ep
        ), '[]'::jsonb)
    ) into v_result;

    return v_result;
end;
$$ language plpgsql security definer set search_path = public, pg_temp;

revoke all on function public.get_concept_subgraph(uuid, uuid, integer, integer) from public, anon;
grant execute on function public.get_concept_subgraph(uuid, uuid, integer, integer) to authenticated, service_role;

-- =========================================================================
-- P3-3: Idempotently schedule public.purge_old_verification_attempts()
-- =========================================================================
-- Only schedules if pg_cron is installed and the cron schema exists.
-- Safe to re-run: unschedules any prior job with the same name before creating it.
do $$
declare
  v_job_id bigint;
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_namespace where nspname = 'cron')
     and to_regprocedure('public.purge_old_verification_attempts()') is not null then
    for v_job_id in
      execute $q$
        select jobid
        from cron.job
        where jobname = 'purge-old-verification-attempts'
      $q$
    loop
      execute format('select cron.unschedule(%L::bigint)', v_job_id);
    end loop;

    execute $q$
      select cron.schedule(
        'purge-old-verification-attempts',
        '0 3 * * *',
        'select public.purge_old_verification_attempts();'
      )
    $q$;
  else
    raise notice 'Skipping pg_cron schedule for purge_old_verification_attempts: pg_cron extension, cron schema, or target function not present.';
  end if;
end;
$$;
