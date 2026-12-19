-- Remove chat assistant and mindmap builder from the unified app_agents flow.
delete from public.app_agents
where capability in ('chat', 'mind_map_builder');
