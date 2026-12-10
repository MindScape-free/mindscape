-- Guest import IDs are stable per account and local draft. Retrying may repair
-- an old import, but has no authority to replace the saved map or its sources.
create function public.import_guest_canvas_map(
  p_owner_id uuid, p_map_id uuid, p_metadata jsonb, p_content jsonb, p_sources jsonb
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_meta public.mindmaps := jsonb_populate_record(null::public.mindmaps, p_metadata);
  v_inserted uuid;
begin
  if auth.uid() is distinct from p_owner_id or p_owner_id is null then
    raise exception 'This import belongs to a different account' using errcode = '42501';
  end if;

  insert into public.mindmaps (
    id, user_id, topic, summary, mode, depth, ai_persona, source_file_type, source_url,
    thumbnail_prompt, thumbnail_url, node_count, is_public, is_sub_map,
    pinned_messages, search_sources, search_timestamp, content, created_at, updated_at
  ) values (
    p_map_id, p_owner_id, v_meta.topic, v_meta.summary, v_meta.mode, v_meta.depth,
    v_meta.ai_persona, v_meta.source_file_type, v_meta.source_url, v_meta.thumbnail_prompt,
    v_meta.thumbnail_url, v_meta.node_count, false, false, v_meta.pinned_messages,
    v_meta.search_sources, v_meta.search_timestamp, p_content, now(), now()
  ) on conflict (id) do nothing returning id into v_inserted;

  if v_inserted is null then
    perform 1 from public.mindmaps where id = p_map_id and user_id = p_owner_id for update;
    if not found then
      raise exception 'The guest map was not confirmed for this account' using errcode = 'P0002';
    end if;

    if jsonb_typeof(p_content->'videoSourceCoverage') = 'array' then
      update public.mindmaps
        set content = coalesce(content, '{}'::jsonb) || jsonb_build_object('videoSourceCoverage', p_content->'videoSourceCoverage'),
            updated_at = now()
        where id = p_map_id and user_id = p_owner_id
          and not coalesce(content ? 'videoSourceCoverage', false);
    end if;
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_sources) as s(canvas_slot text, raw_content text)
    where s.canvas_slot is null or s.raw_content is null
  ) then
    raise exception 'A guest attachment is missing its position or content' using errcode = '23514';
  end if;

  insert into public.map_sources (map_id, user_id, canvas_slot, source_type, source_title, source_url, raw_content, metadata)
  select p_map_id, p_owner_id, s.canvas_slot, s.source_type, s.source_title, s.source_url,
    s.raw_content, coalesce(s.metadata, '{}'::jsonb)
  from jsonb_to_recordset(p_sources) as s(
    canvas_slot text, source_type text, source_title text, source_url text, raw_content text, metadata jsonb
  )
  on conflict (map_id, canvas_slot) do nothing;

  if exists (
    select 1 from jsonb_to_recordset(p_sources) as expected(canvas_slot text)
    where not exists (
      select 1 from public.map_sources s
      where s.map_id = p_map_id and s.user_id = p_owner_id and s.canvas_slot = expected.canvas_slot
    )
  ) then
    raise exception 'The database did not confirm all guest attachments' using errcode = 'P0002';
  end if;

  return p_map_id;
end;
$$;

revoke all on function public.import_guest_canvas_map(uuid, uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.import_guest_canvas_map(uuid, uuid, jsonb, jsonb, jsonb) to authenticated;
