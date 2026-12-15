begin;
insert into public.adk_agents(id,config) values('18000000-0000-4000-8000-000000000001','{"name":"test"}');
insert into public.adk_plans(id,name,enabled,is_default,monthly_executions,monthly_tokens) values('18000000-0000-4000-8000-000000000002','Test plan',true,true,1,1000);
do $$
declare x jsonb; y jsonb; eid uuid; tid uuid;
begin
 x:=public.adk_begin('2a10f8b8-11b1-44ca-bca3-000000000001','18000000-0000-4000-8000-000000000001','18000000-0000-4000-8000-000000000003','test-chat','chat','home-chat','test','hello',100,10,false);
 if x->>'id' is null then raise exception 'Could not reserve execution: %',x; end if;
 eid:=(x->>'id')::uuid; tid:=(x->>'thread_id')::uuid;
 y:=public.adk_begin('2a10f8b8-11b1-44ca-bca3-000000000001','18000000-0000-4000-8000-000000000001','18000000-0000-4000-8000-000000000003','test-chat','chat','home-chat','test','hello',100,10,false);
 if y->>'duplicate'<>'true' or y->>'id'<>eid::text then raise exception 'Idempotency failed'; end if;
 if public.adk_delete_thread('2a10f8b8-11b1-44ca-bca3-000000000001',tid)<>'busy' then raise exception 'Active thread deletion allowed'; end if;
 if public.adk_finish('2a10f8b8-11b1-44ca-bca3-000000000002',eid,'complete','wrong',1,1,1) then raise exception 'Cross-user finish allowed'; end if;
 if not public.adk_finish('2a10f8b8-11b1-44ca-bca3-000000000001',eid,'complete','world',2,3,10) then raise exception 'Finish failed'; end if;
 if public.adk_finish('2a10f8b8-11b1-44ca-bca3-000000000001',eid,'complete','again',2,3,10) then raise exception 'Duplicate finish allowed'; end if;
 if (select count(*) from public.adk_messages where thread_id=tid)<>2 then raise exception 'Message persistence failed'; end if;
 if public.adk_delete_thread('2a10f8b8-11b1-44ca-bca3-000000000002',tid)<>'missing' then raise exception 'Cross-user deletion allowed'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','2a10f8b8-11b1-44ca-bca3-000000000002',true);
do $$ begin
 if exists(select 1 from public.adk_threads) or exists(select 1 from public.adk_messages) or exists(select 1 from public.adk_executions) then raise exception 'Conversation leaked'; end if;
 if has_table_privilege('authenticated','public.adk_agents','SELECT') or has_function_privilege('authenticated','public.adk_begin(uuid,uuid,uuid,text,text,text,text,text,integer,integer,boolean)','EXECUTE') then raise exception 'Privileged registry exposed'; end if;
end $$;
select set_config('request.jwt.claim.sub','2a10f8b8-11b1-44ca-bca3-000000000001',true);
do $$ begin
 if has_column_privilege('authenticated','public.users','is_admin','UPDATE') or has_column_privilege('authenticated','public.users','is_admin','INSERT') then raise exception 'Server-managed role permissions are too broad'; end if;
 if public.adk_update_profile('CI Profile Owner') <> 'CI Profile Owner' then raise exception 'Own profile edit failed'; end if;
 if not exists(select 1 from public.user_profiles where user_id=auth.uid() and display_name='CI Profile Owner') then raise exception 'Profile mirror was not saved'; end if;
end $$;
reset role;
do $$ declare t uuid; x jsonb; begin
 select id into t from public.adk_threads where session_id='test-chat';
 if public.adk_delete_thread('2a10f8b8-11b1-44ca-bca3-000000000001',t)<>'deleted' then raise exception 'Delete failed'; end if;
 if not exists(select 1 from public.adk_executions where request_id='18000000-0000-4000-8000-000000000003') then raise exception 'Usage removed with thread'; end if;
 x:=public.adk_begin('2a10f8b8-11b1-44ca-bca3-000000000001','18000000-0000-4000-8000-000000000001','18000000-0000-4000-8000-000000000004','new','chat','home-chat','test','again',100,10,false);
 if x->>'error'<>'quota' then raise exception 'Quota bypass: %',x; end if;
end $$;
rollback;