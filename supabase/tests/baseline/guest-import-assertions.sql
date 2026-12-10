begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '2a10f8b8-11b1-44ca-bca3-000000000001', true);

do $$
declare
  owner_id constant uuid := '2a10f8b8-11b1-44ca-bca3-000000000001';
  guest_id constant uuid := '2d5a17ad-f6ac-8ea2-913a-000000000002';
  legacy_id constant uuid := 'a812119c-34af-43c3-8f6f-000000000001';
  meta constant jsonb := '{"topic":"Guest map","mode":"single","is_public":true}';
  outline constant jsonb := '{"videoSourceCoverage":["Transcript"],"revision":1}';
  attachments constant jsonb := '[
    {"canvas_slot":"primary","source_type":"pdf","raw_content":"Original PDF","metadata":{"extractedText":"PDF text"}},
    {"canvas_slot":"secondary","source_type":"image","raw_content":"Image"}
  ]';
begin
  begin
    perform public.import_guest_canvas_map(owner_id, guest_id, meta, outline,
      '[{"canvas_slot":"primary","raw_content":"Ok"},{"canvas_slot":"invalid","raw_content":"Fail"}]');
    raise exception 'Invalid guest attachment was accepted';
  exception when check_violation then
    null;
  end;
  if exists (select 1 from public.mindmaps where id = guest_id)
    or exists (select 1 from public.map_sources where map_id = guest_id)
  then raise exception 'Guest import left a partial save'; end if;

  if public.import_guest_canvas_map(owner_id, guest_id, meta, outline, attachments) is distinct from guest_id
  then raise exception 'Guest import did not confirm the retry'; end if;
  if not exists (select 1 from public.mindmaps where id = guest_id and not is_public and content = outline)
    or not exists (select 1 from public.map_sources where map_id = guest_id
      and canvas_slot = 'primary' and raw_content = 'Original PDF' and metadata->>'extractedText' = 'PDF text')
  then raise exception 'Guest import lost privacy, coverage, or the PDF attachment'; end if;

  update public.mindmaps set topic = 'Account edit', content = '{"videoSourceCoverage":["Edited coverage"],"revision":2}'
    where id = guest_id;
  update public.map_sources set raw_content = 'Account source edit'
    where map_id = guest_id and canvas_slot = 'primary';
  perform public.import_guest_canvas_map(owner_id, guest_id, meta, outline, attachments);
  if not exists (select 1 from public.mindmaps where id = guest_id and topic = 'Account edit'
      and content = '{"videoSourceCoverage":["Edited coverage"],"revision":2}'::jsonb)
    or not exists (select 1 from public.map_sources where map_id = guest_id
      and canvas_slot = 'primary' and raw_content = 'Account source edit')
    or not exists (select 1 from public.map_sources where map_id = guest_id
      and canvas_slot = 'secondary' and raw_content = 'Image')
    or (select count(*) from public.map_sources where map_id = guest_id) <> 2
  then raise exception 'Retry overwrote edited content or duplicated attachments'; end if;

  -- Old imports could have a map row with no coverage and a missing source slot.
  perform public.import_guest_canvas_map(owner_id, legacy_id, meta, outline, attachments);
  if not exists (select 1 from public.mindmaps where id = legacy_id and topic = 'Migration fixture'
      and content->'videoSourceCoverage' = '["Transcript"]'::jsonb)
    or not exists (select 1 from public.map_sources where map_id = legacy_id and canvas_slot = 'secondary')
  then raise exception 'A previously imported map could not recover missing data'; end if;

  perform set_config('request.jwt.claim.sub', '2a10f8b8-11b1-44ca-bca3-000000000002', true);
  begin
    perform public.import_guest_canvas_map(owner_id, guest_id, meta, outline, attachments);
    raise exception 'A different account was allowed to complete a guest import';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;
rollback;
