-- Tighten app_agents capability check to image_studio only and strip chat/builder models from catalog.
delete from public.app_agents
where capability in ('chat', 'mind_map_builder');

alter table public.app_agents
  drop constraint if exists app_agents_capability_check;

alter table public.app_agents
  add constraint app_agents_capability_check
  check (capability in ('image_studio'));

update public.app_agent_catalog
set models = coalesce(
  (
    select jsonb_agg(elem)
    from jsonb_array_elements(models) as elem
    where elem->>'capability' = 'image_studio'
  ),
  '[]'::jsonb
),
updated_at = now()
where id = 'default';
