alter table public.map_sources
  add column canvas_slot text check (canvas_slot in ('primary', 'secondary')),
  add constraint map_sources_canvas_slot_key unique (map_id, canvas_slot);

-- Adopt the latest version written to each known Canvas position. Leave any
-- additional legacy rows in place, including sources with unknown provenance.
with candidates as (
  select s.id, s.map_id, s.created_at,
    case
      when s.metadata->>'compareSide' = 'A' then 'primary'
      when s.metadata->>'compareSide' = 'B' then 'secondary'
      when s.metadata ? 'originalLength' and m.mode is distinct from 'compare' then 'primary'
    end as slot
  from public.map_sources s
  join public.mindmaps m on m.id = s.map_id and m.user_id = s.user_id
),
latest as (
  select distinct on (map_id, slot) id, slot
  from candidates
  where slot is not null
  order by map_id, slot, created_at desc nulls last, id desc
)
update public.map_sources s set canvas_slot = latest.slot
from latest where s.id = latest.id;

grant select, insert, update on public.map_sources to authenticated;

create function public.save_canvas_map_with_sources(
  p_map_id uuid,
  p_create boolean,
  p_metadata jsonb,
  p_content jsonb,
  p_expected_node_version text,
  p_sources jsonb
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_owner uuid := auth.uid();
  v_meta public.mindmaps := jsonb_populate_record(null::public.mindmaps, p_metadata);
  v_saved uuid;
begin
  if v_owner is null then
    raise exception 'Sign in to save your map' using errcode = '42501';
  end if;
  if v_meta.parent_map_id is not null and (
    v_meta.parent_map_id = p_map_id or not exists (
      select 1 from public.mindmaps where id = v_meta.parent_map_id and user_id = v_owner
    )
  ) then
    raise exception 'The parent map is not editable' using errcode = '42501';
  end if;

  if p_create then
    insert into public.mindmaps (
      id, user_id, topic, summary, mode, depth, ai_persona, source_file_type, source_url,
      thumbnail_prompt, thumbnail_url, node_count, is_public, is_sub_map, parent_map_id,
      pinned_messages, search_sources, search_timestamp, content, created_at, updated_at
    ) values (
      p_map_id, v_owner, v_meta.topic, v_meta.summary, v_meta.mode, v_meta.depth,
      v_meta.ai_persona, v_meta.source_file_type, v_meta.source_url, v_meta.thumbnail_prompt,
      v_meta.thumbnail_url, v_meta.node_count, v_meta.is_public, v_meta.is_sub_map,
      v_meta.parent_map_id, v_meta.pinned_messages, v_meta.search_sources,
      v_meta.search_timestamp, p_content, now(), now()
    ) on conflict (id) do nothing returning id into v_saved;
  end if;

  -- A duplicate draft ID can follow a committed request whose response was
  -- lost. The same owner and node-tree version checks apply to that retry.
  if v_saved is null then
    update public.mindmaps m set
      topic = v_meta.topic, summary = v_meta.summary, mode = v_meta.mode, depth = v_meta.depth,
      ai_persona = v_meta.ai_persona, source_file_type = v_meta.source_file_type,
      source_url = v_meta.source_url, thumbnail_prompt = v_meta.thumbnail_prompt,
      thumbnail_url = case when p_metadata ? 'thumbnail_url' then v_meta.thumbnail_url else m.thumbnail_url end,
      node_count = v_meta.node_count, is_public = v_meta.is_public, is_sub_map = v_meta.is_sub_map,
      parent_map_id = v_meta.parent_map_id, pinned_messages = v_meta.pinned_messages,
      search_sources = v_meta.search_sources, search_timestamp = v_meta.search_timestamp,
      content = p_content, updated_at = now()
    where m.id = p_map_id and m.user_id = v_owner
      and (m.content->>'nodeTreeVersion') is not distinct from p_expected_node_version
    returning m.id into v_saved;
  end if;
  if v_saved is null then
    raise exception 'This mind map could not be found or is no longer editable' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_sources) as s(canvas_slot text, raw_content text)
    where s.canvas_slot is null or s.raw_content is null
  ) then
    raise exception 'An attachment is missing its position or content' using errcode = '23514';
  end if;

  insert into public.map_sources (map_id, user_id, canvas_slot, source_type, source_title, source_url, raw_content, metadata)
  select v_saved, v_owner, s.canvas_slot, s.source_type, s.source_title, s.source_url, s.raw_content, coalesce(s.metadata, '{}'::jsonb)
  from jsonb_to_recordset(p_sources) as s(
    canvas_slot text, source_type text, source_title text, source_url text, raw_content text, metadata jsonb
  )
  on conflict (map_id, canvas_slot) do update set
    source_type = excluded.source_type, source_title = excluded.source_title,
    source_url = excluded.source_url, raw_content = excluded.raw_content, metadata = excluded.metadata;

  return v_saved;
end;
$$;

revoke all on function public.save_canvas_map_with_sources(uuid, boolean, jsonb, jsonb, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_canvas_map_with_sources(uuid, boolean, jsonb, jsonb, text, jsonb) to authenticated;
