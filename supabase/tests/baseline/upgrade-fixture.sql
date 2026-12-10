insert into auth.users (id, email, raw_user_meta_data) values
  ('2a10f8b8-11b1-44ca-bca3-000000000001', 'owner@example.invalid', '{"username":"Baseline Owner"}'),
  ('2a10f8b8-11b1-44ca-bca3-000000000002', 'reader@example.invalid', '{}');

insert into public.mindmaps (id, user_id, topic, is_public, pinned_messages)
values ('a812119c-34af-43c3-8f6f-000000000001', '2a10f8b8-11b1-44ca-bca3-000000000001',
  'Migration fixture', true, '[{"content":"Private fixture pin"}]');

insert into public.public_mindmaps (id, original_author_id, topic, is_public)
values ('a812119c-34af-43c3-8f6f-000000000001', '2a10f8b8-11b1-44ca-bca3-000000000001',
  'Migration fixture', true);

insert into public.chat_sessions (id, user_id, map_id, messages)
values ('baseline-upgrade-chat', '2a10f8b8-11b1-44ca-bca3-000000000001',
  'a812119c-34af-43c3-8f6f-000000000001', '[{"content":"Fixture message"}]');

insert into public.ai_calls (id, user_id, task_type, provider, model, latency_ms)
values ('baseline-upgrade-ai', '2a10f8b8-11b1-44ca-bca3-000000000001', 'test', 'test', 'test', 1);

insert into public.analytics_events (id, user_id, event_name, category)
values ('f4b093d2-853f-4931-909d-000000000001', '2a10f8b8-11b1-44ca-bca3-000000000001', 'migration', 'test');
