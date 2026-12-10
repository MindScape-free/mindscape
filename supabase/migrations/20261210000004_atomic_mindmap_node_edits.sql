-- Server action only. Keep parent updates and explicitly confirmed sub-map deletion atomic.
create or replace function public.commit_mindmap_node_edit(
  p_owner uuid, p_map uuid, p_expected jsonb, p_scope jsonb, p_delete uuid[]
) returns timestamptz
language plpgsql
security invoker
set search_path = ''
set lock_timeout = '3s'
as $$
declare
  v_revision timestamptz := clock_timestamp();
  v_count int;
begin
  if p_scope is null then
    return (select clock_timestamp() from public.mindmaps where id = p_map and user_id = p_owner);
  end if;
  -- Briefly serialize map writes while validating the confirmed scope; no model call runs in this transaction.
  lock table public.mindmaps in share row exclusive mode;
  if not exists (select 1 from public.mindmaps where id = p_map and user_id = p_owner) then
    raise exception 'Map not editable' using errcode = '42501';
  end if;
  if exists (
    (select id, updated_at from public.mindmaps where user_id = p_owner
      except select id, revision from jsonb_to_recordset(p_expected) as x(id uuid, revision timestamptz))
    union all
    (select id, revision from jsonb_to_recordset(p_expected) as x(id uuid, revision timestamptz)
      except select id, updated_at from public.mindmaps where user_id = p_owner)
  ) then
    raise exception 'Map collection changed' using errcode = '40001';
  end if;
  if p_map = any(p_delete) or exists (
    select 1 from public.mindmaps
    where not (id = any(p_delete))
      and (parent_map_id = any(p_delete) or content->>'parentMapId' = any(p_delete::text[]))
  ) then
    raise exception 'Sub-map has an unconfirmed dependent' using errcode = '40001';
  end if;

  if exists (
    with recursive descendants(id) as (
      select p_map
      union
      select child.id from public.mindmaps child join descendants d
        on (child.parent_map_id = d.id or (child.parent_map_id is null and child.content->>'parentMapId' = d.id::text))
      where child.user_id = p_owner
    )
    select 1 from unnest(p_delete) as requested(id)
    where not exists (select 1 from descendants where descendants.id = requested.id)
  ) then
    raise exception 'Sub-map outside the confirmed map hierarchy' using errcode = '42501';
  end if;
  delete from public.public_mindmaps where original_author_id = p_owner and id::text = any(p_delete::text[]);
  delete from public.shared_mindmaps where original_author_id = p_owner and original_map_id::text = any(p_delete::text[]);
  delete from public.mindmaps where user_id = p_owner and id = any(p_delete);
  get diagnostics v_count = row_count;
  if v_count <> cardinality(p_delete) then
    raise exception 'Sub-map deletion changed' using errcode = '40001';
  end if;
  update public.mindmaps
    set content = content || (p_scope - 'nodeCount'),
        node_count = (p_scope->>'nodeCount')::int,
        updated_at = v_revision
    where id = p_map and user_id = p_owner;
  update public.public_mindmaps
    set content = coalesce(content, '{}'::jsonb) || jsonb_build_object('subTopics', p_scope->'subTopics'), updated_at = v_revision
    where id::text = p_map::text and original_author_id = p_owner;
  update public.shared_mindmaps
    set content = coalesce(content, '{}'::jsonb) || jsonb_build_object('subTopics', p_scope->'subTopics', 'nodeCount', p_scope->'nodeCount'), updated_at = v_revision
    where original_map_id::text = p_map::text and original_author_id = p_owner;
  return v_revision;
end;
$$;
-- Background generation must not attach a new map to a source deleted while the AI worked.
create or replace function public.check_new_submap_source_node()
returns trigger language plpgsql security invoker set search_path = ''
as $$
declare
  v_origin text := new.content->>'sourceNodeId';
begin
  if v_origin is null or new.parent_map_id is null then return new; end if;
  if tg_op = 'UPDATE' then
    if old.parent_map_id is not distinct from new.parent_map_id
      and old.content->>'sourceNodeId' is not distinct from v_origin then return new; end if;
  end if;
  if not exists (
    select 1 from public.mindmaps parent
    where parent.id = new.parent_map_id and parent.user_id = new.user_id
      and jsonb_path_exists(coalesce(parent.content, '{}'::jsonb), '$.subTopics.**.id ? (@ == $origin)', jsonb_build_object('origin', v_origin))
  ) then
    raise exception 'The source node is no longer present. Reopen the parent map.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists check_new_submap_source_node on public.mindmaps;
create trigger check_new_submap_source_node before insert or update of parent_map_id, content on public.mindmaps
for each row execute function public.check_new_submap_source_node();

revoke all on function public.commit_mindmap_node_edit(uuid, uuid, jsonb, jsonb, uuid[]) from public, anon, authenticated;
grant execute on function public.commit_mindmap_node_edit(uuid, uuid, jsonb, jsonb, uuid[]) to service_role;
