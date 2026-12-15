-- Supabase-only agent persistence; private writes through service-role RPCs.
create table public.adk_agents (
 id uuid primary key default gen_random_uuid(), config jsonb not null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.adk_mappings (
 id uuid primary key default gen_random_uuid(), agent_id uuid not null references public.adk_agents on delete cascade,
 target_type text not null check(target_type in ('screen','chat','feature','workflow')),
 target_id text not null, priority integer not null default 0, enabled boolean not null default true,
 is_default boolean not null default false, access text not null default 'authenticated' check(access in ('authenticated','admin')),
 context text not null default '', unique(agent_id,target_type,target_id)
);
create unique index adk_mapping_default on public.adk_mappings(target_type,target_id) where enabled and is_default;
create index adk_mapping_target on public.adk_mappings(target_type,target_id,enabled,is_default desc,priority desc);
create table public.adk_plans (
 id uuid primary key default gen_random_uuid(), name text not null, enabled boolean not null default false,
 is_default boolean not null default false, monthly_executions integer not null check(monthly_executions >= 0),
 monthly_tokens bigint not null check(monthly_tokens >= 0),
 created_at timestamptz not null default now()
);
create unique index adk_plan_default on public.adk_plans(is_default) where enabled and is_default;
create table public.adk_entitlements (
 user_id uuid primary key references auth.users on delete cascade,
 plan_id uuid not null references public.adk_plans, expires_at timestamptz
);
create table public.adk_threads (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,
 agent_id uuid references public.adk_agents on delete set null, session_id text not null,
 target_type text not null, target_id text not null, title text not null default 'Untitled',
 metadata jsonb not null default '{}', archived boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(user_id,session_id,target_type,target_id)
);
create index adk_threads_owner on public.adk_threads(user_id,updated_at desc,id);
create table public.adk_executions (
 id uuid primary key, user_id uuid not null references auth.users on delete cascade,
 thread_id uuid references public.adk_threads on delete set null, agent_id uuid references public.adk_agents on delete set null,
 request_id uuid not null, status text not null check(status in ('running','complete','failed','cancelled')),
 model text not null, reserved_tokens integer not null check(reserved_tokens>=0),
 input_tokens integer check(input_tokens>=0), output_tokens integer check(output_tokens>=0),
 duration_ms integer, created_at timestamptz not null default now(), finished_at timestamptz,
 unique(user_id,request_id)
);
create index adk_execution_usage on public.adk_executions(user_id,created_at);
create unique index adk_execution_active_thread on public.adk_executions(thread_id) where status='running' and thread_id is not null;
create table public.adk_messages (
 id bigint generated always as identity primary key, thread_id uuid not null references public.adk_threads on delete cascade,
 execution_id uuid not null references public.adk_executions on delete cascade,
 role text not null check(role in ('user','assistant')), content text not null,
 status text not null default 'complete', created_at timestamptz not null default now(),
 unique(execution_id,role)
);
create index adk_messages_thread on public.adk_messages(thread_id,id desc);
create table public.adk_audit (
 id bigint generated always as identity primary key, actor uuid references auth.users on delete set null,
 action text not null, object_id text not null, created_at timestamptz not null default now()
);
-- User-facing reads have owner RLS; all writes and private config are service-only.
do $$ declare t text; begin
 foreach t in array array['adk_agents','adk_mappings','adk_plans','adk_entitlements','adk_threads','adk_executions','adk_messages','adk_audit'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public, anon, authenticated',t);
 execute format('grant all on public.%I to service_role',t);
 end loop;
end $$;
grant usage,select on sequence public.adk_messages_id_seq,public.adk_audit_id_seq to service_role;
grant select on public.adk_threads,public.adk_messages,public.adk_plans,public.adk_entitlements,public.adk_executions to authenticated;
create policy adk_thread_owner on public.adk_threads for select to authenticated using (user_id=(select auth.uid()));
create policy adk_message_owner on public.adk_messages for select to authenticated using (exists(select 1 from public.adk_threads t where t.id=thread_id and t.user_id=(select auth.uid())));
create policy adk_execution_owner on public.adk_executions for select to authenticated using (user_id=(select auth.uid()));
create policy adk_plan_read on public.adk_plans for select to authenticated using (enabled);
create policy adk_entitlement_owner on public.adk_entitlements for select to authenticated using (user_id=(select auth.uid()));
-- Atomic idempotency, user quota, concurrency and user message reservation. Only trusted backend calls.
create function public.adk_begin(p_user uuid,p_agent uuid,p_request uuid,p_session text,p_target_type text,p_target_id text,p_model text,p_prompt text,p_reserve integer,p_rpm integer,p_test boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare e public.adk_executions; t public.adk_threads; plan public.adk_plans; n bigint; tokens bigint; eid uuid:=gen_random_uuid(); begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 perform 1 from auth.users where id=p_user for key share;
 if not found then return jsonb_build_object('error','no_user'); end if;
 select * into e from public.adk_executions where user_id=p_user and request_id=p_request;
 if found then return jsonb_build_object('duplicate',true,'id',e.id,'status',e.status); end if;
 update public.adk_executions set status='failed',finished_at=now() where user_id=p_user and status='running' and created_at<now()-interval '10 minutes';
 if (select count(*) from public.adk_executions where user_id=p_user and created_at>=now()-interval '1 minute')>=p_rpm then
 return jsonb_build_object('error','rate_limit'); end if;
 if (select count(*) from public.adk_executions where user_id=p_user and status='running')>=2 then
 return jsonb_build_object('error','busy'); end if;
 if not p_test then
 select p.* into plan from public.adk_entitlements a join public.adk_plans p on p.id=a.plan_id where a.user_id=p_user and (a.expires_at is null or a.expires_at>now()) and p.enabled;
 if not found then select * into plan from public.adk_plans where enabled and is_default; end if;
 if plan.id is null then return jsonb_build_object('error','no_plan'); end if;
 select count(*),coalesce(sum(coalesce(input_tokens+output_tokens,reserved_tokens)),0) into n,tokens from public.adk_executions where user_id=p_user and created_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC';
 if n>=plan.monthly_executions or tokens+p_reserve>plan.monthly_tokens then return jsonb_build_object('error','quota'); end if;
 if p_target_type <> 'feature' then
 insert into public.adk_threads(user_id,agent_id,session_id,target_type,target_id,title) values(p_user,p_agent,p_session,p_target_type,p_target_id,left(p_prompt,100))
 on conflict(user_id,session_id,target_type,target_id) do nothing;
 select * into t from public.adk_threads where user_id=p_user and session_id=p_session and target_type=p_target_type and target_id=p_target_id for update;
 if t.archived or t.agent_id is distinct from p_agent then return jsonb_build_object('error','thread_conflict'); end if;
 if exists(select 1 from public.adk_executions where thread_id=t.id and status='running') then return jsonb_build_object('error','busy'); end if;
 update public.adk_threads set updated_at=now() where id=t.id;
 end if;
 end if;
 insert into public.adk_executions(id,user_id,thread_id,agent_id,request_id,status,model,reserved_tokens) values(eid,p_user,t.id,p_agent,p_request,'running',p_model,p_reserve);
 if t.id is not null then insert into public.adk_messages(thread_id,execution_id,role,content) values(t.id,eid,'user',p_prompt); end if;
 return jsonb_build_object('id',eid,'thread_id',t.id,'duplicate',false);
end $$;
create function public.adk_finish(p_user uuid,p_execution uuid,p_status text,p_content text,p_input integer,p_output integer,p_duration integer)
returns boolean language plpgsql security invoker set search_path='' as $$
declare e public.adk_executions; begin
 if p_status not in ('complete','failed','cancelled') then raise exception 'invalid status'; end if;
 update public.adk_executions set status=p_status,input_tokens=p_input,output_tokens=p_output,duration_ms=p_duration,finished_at=now()
 where id=p_execution and user_id=p_user and status='running' returning * into e;
 if not found then return false; end if;
 if e.thread_id is not null and p_content<>'' then insert into public.adk_messages(thread_id,execution_id,role,content,status) values(e.thread_id,e.id,'assistant',p_content,p_status); end if;
 return true;
end $$;
revoke all on function public.adk_begin(uuid,uuid,uuid,text,text,text,text,text,integer,integer,boolean) from public,anon,authenticated;
revoke all on function public.adk_finish(uuid,uuid,text,text,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.adk_begin(uuid,uuid,uuid,text,text,text,text,text,integer,integer,boolean) to service_role;
grant execute on function public.adk_finish(uuid,uuid,text,text,integer,integer,integer) to service_role;

create function public.adk_delete_thread(p_user uuid,p_thread uuid)
returns text language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 if not exists(select 1 from public.adk_threads where user_id=p_user and id=p_thread) then return 'missing'; end if;
 if exists(select 1 from public.adk_executions where thread_id=p_thread and status='running' and created_at>=now()-interval '10 minutes') then return 'busy'; end if;
 delete from public.adk_threads where id=p_thread and user_id=p_user;
 return 'deleted';
end $$;
revoke all on function public.adk_delete_thread(uuid,uuid) from public,anon,authenticated;
grant execute on function public.adk_delete_thread(uuid,uuid) to service_role;
