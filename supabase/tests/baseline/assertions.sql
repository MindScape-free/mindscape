begin;

do $$
begin
  if not exists (select 1 from public.users
    where id = '2a10f8b8-11b1-44ca-bca3-000000000001' and display_name = 'Baseline Owner' and is_admin = false)
  then raise exception 'Signup did not create the expected public profile'; end if;

  if not exists (select 1 from public.mindmaps where id = 'a812119c-34af-43c3-8f6f-000000000001'
    and pinned_messages = '[{"content":"Private fixture pin"}]')
  then raise exception 'Map or pin was not preserved'; end if;

  if not exists (select 1 from public.chat_sessions where id = 'baseline-upgrade-chat'
    and messages = '[{"content":"Fixture message"}]')
  then raise exception 'Chat history was not preserved'; end if;

  if not exists (select 1 from public.ai_calls where id = 'baseline-upgrade-ai' and latency_ms = 1)
    or not exists (select 1 from public.analytics_events
      where id = 'f4b093d2-853f-4931-909d-000000000001' and event_name = 'migration')
  then raise exception 'Telemetry fixtures were not preserved'; end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '2a10f8b8-11b1-44ca-bca3-000000000001', true);
do $$
begin
  if not exists (select 1 from public.mindmaps where id = 'a812119c-34af-43c3-8f6f-000000000001')
  then raise exception 'Owner could not read editable map'; end if;
end;
$$;

select set_config('request.jwt.claim.sub', '2a10f8b8-11b1-44ca-bca3-000000000002', true);
do $$
begin
  if exists (select 1 from public.mindmaps where id = 'a812119c-34af-43c3-8f6f-000000000001')
  then raise exception 'Published map exposed the editable record'; end if;
end;
$$;

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
begin
  if not exists (select 1 from public.public_mindmaps where id = 'a812119c-34af-43c3-8f6f-000000000001')
  then raise exception 'Anonymous reader could not read the published copy'; end if;
end;
$$;

reset role;
do $$
begin
  if public.delete_account_and_record_exit('2a10f8b8-11b1-44ca-bca3-000000000001', 'other') is distinct from true
  then raise exception 'Account deletion did not confirm success'; end if;
  if exists (select 1 from public.ai_calls where id = 'baseline-upgrade-ai')
    or exists (select 1 from public.analytics_events where id = 'f4b093d2-853f-4931-909d-000000000001')
    or exists (select 1 from public.chat_sessions where id = 'baseline-upgrade-chat')
    or exists (select 1 from public.public_mindmaps where id = 'a812119c-34af-43c3-8f6f-000000000001')
  then raise exception 'Account deletion left fixture records behind'; end if;
end;
$$;

rollback;
