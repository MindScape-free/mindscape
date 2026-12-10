begin;

set local role authenticated;
select set_config('request.jwt.claim.sub', '2a10f8b8-11b1-44ca-bca3-000000000001', true);

do $$
declare
  map_id_to_save constant uuid := '2d5a17ad-f6ac-4ea2-913a-000000000001';
  legacy_map_id constant uuid := 'a812119c-34af-43c3-8f6f-000000000001';
  metadata constant jsonb := '{"topic":"Transactional sources","mode":"compare","is_public":false,"is_sub_map":false}';
  valid_sources constant jsonb := '[
    {"canvas_slot":"primary","source_type":"text","raw_content":"Source A"},
    {"canvas_slot":"secondary","source_type":"text","raw_content":"Source B"}
  ]';
  bad_sources constant jsonb := '[
    {"canvas_slot":"primary","source_type":"text","raw_content":"Uncommitted A"},
    {"canvas_slot":"invalid","source_type":"text","raw_content":"Rejected B"}
  ]';
begin
  if exists (select 1 from public.map_sources where map_id = legacy_map_id) and
    not exists (
      select 1 from public.map_sources
      where map_id = legacy_map_id and canvas_slot = 'primary' and raw_content = 'Latest source'
    ) then
    raise exception 'The latest legacy source was not assigned to its existing Canvas position';
  end if;

  begin
    perform public.save_canvas_map_with_sources(map_id_to_save, true, metadata, '{"revision":1}', null, bad_sources);
    raise exception 'Invalid attachment was accepted';
  exception when check_violation then
    null;
  end;
  if exists (select 1 from public.mindmaps where id = map_id_to_save)
    or exists (select 1 from public.map_sources where map_id = map_id_to_save)
  then raise exception 'An attachment failure left a partial create'; end if;

  perform public.save_canvas_map_with_sources(map_id_to_save, true, metadata, '{"revision":1}', null, valid_sources);
  -- Retry the same insert identity as if the first response was lost.
  perform public.save_canvas_map_with_sources(map_id_to_save, true, metadata, '{"revision":1}', null, valid_sources);
  begin
    perform public.save_canvas_map_with_sources(map_id_to_save, false, metadata, '{"revision":2}', null, bad_sources);
    raise exception 'Invalid attachment update was accepted';
  exception when check_violation then
    null;
  end;
  if (select content from public.mindmaps where id = map_id_to_save) is distinct from '{"revision":1}'::jsonb
    or (select raw_content from public.map_sources where map_id = map_id_to_save and canvas_slot = 'primary') is distinct from 'Source A'
  then raise exception 'An attachment failure changed the previously saved revision'; end if;

  perform public.save_canvas_map_with_sources(map_id_to_save, false, metadata, '{"revision":2}', null,
    '[{"canvas_slot":"primary","source_type":"text","raw_content":"Replacement A"}]');
  if (select content from public.mindmaps where id = map_id_to_save) is distinct from '{"revision":2}'::jsonb
    or (select count(*) from public.map_sources where map_id = map_id_to_save) <> 2
    or (select raw_content from public.map_sources where map_id = map_id_to_save and canvas_slot = 'primary') is distinct from 'Replacement A'
    or (select raw_content from public.map_sources where map_id = map_id_to_save and canvas_slot = 'secondary') is distinct from 'Source B'
  then raise exception 'Retry duplicated attachments or lost an untouched slot'; end if;

  perform set_config('request.jwt.claim.sub', '2a10f8b8-11b1-44ca-bca3-000000000002', true);
  begin
    perform public.save_canvas_map_with_sources(map_id_to_save, false, metadata, '{"revision":3}', null, valid_sources);
    raise exception 'A non-owner could save someone else’s map';
  exception when no_data_found then
    null;
  end;
end;
$$;

rollback;
