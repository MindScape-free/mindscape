-- Keep the legacy UI's explicit clear/delete operation consistent with the normalized ADK history.
create schema if not exists adk_private;
revoke all on schema adk_private from public,anon,authenticated;
create function adk_private.clear_agent_history()
returns trigger language plpgsql security definer set search_path='' as $$
declare uid uuid; sid text; begin
 if tg_op='DELETE' then uid:=old.user_id; sid:=old.id;
 elsif jsonb_array_length(case when jsonb_typeof(coalesce(new.messages::jsonb,'[]'))='array' then coalesce(new.messages::jsonb,'[]') else '[]' end)=0
 and jsonb_array_length(case when jsonb_typeof(coalesce(old.messages::jsonb,'[]'))='array' then coalesce(old.messages::jsonb,'[]') else '[]' end)>0
 then uid:=old.user_id; sid:=old.id;
 else return new; end if;
 if uid is not null then
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 if exists(select 1 from public.adk_threads t join public.adk_executions e on e.thread_id=t.id where t.user_id=uid and t.session_id=sid and e.status='running' and e.created_at>=now()-interval '10 minutes') then
 raise exception 'Stop the current agent execution before clearing chat' using errcode='55000'; end if;
 delete from public.adk_threads where user_id=uid and session_id=sid;
 end if;
 if tg_op='DELETE' then return old; else return new; end if;
end $$;
revoke all on function adk_private.clear_agent_history() from public,anon,authenticated;
create trigger adk_legacy_history_clear before delete or update of messages on public.chat_sessions for each row execute function adk_private.clear_agent_history();
-- Prevent account deletion from orphaning externally billed subscriptions or uploaded objects.
create function adk_private.account_delete_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(old.id::text,0));
 if exists(select 1 from public.adk_subscriptions where user_id=old.id and status not in ('canceled','incomplete_expired')) then
 raise exception 'Cancel the paid subscription before deleting the account' using errcode='55000'; end if;
 if exists(select 1 from public.adk_files where user_id=old.id) then
 raise exception 'Remove stored files before deleting the account' using errcode='55000'; end if;
 return old;
end $$;
revoke all on function adk_private.account_delete_guard() from public,anon,authenticated;
create trigger adk_account_delete_guard before delete on auth.users for each row execute function adk_private.account_delete_guard();

-- The old migrations define owner RLS policies but do not explicitly grant
-- user_profiles access on installations with automatic API grants disabled.
-- Grant only the two columns needed by this invoker RPC.
grant select(user_id,display_name), insert(user_id,display_name), update(display_name)
 on public.user_profiles to authenticated;
-- The administrator role is server-managed. Preserve existing profile writes
-- while preventing client roles from modifying server-managed role information.
revoke insert, update on public.users from public, anon, authenticated;
revoke insert(is_admin), update(is_admin) on public.users from public, anon, authenticated;
grant select(id) on public.users to authenticated;
grant insert(id,email,display_name,photo_url,preferences,statistics,activity,unlocked_achievements,created_at,updated_at,last_active),
 update(id,email,display_name,photo_url,preferences,statistics,activity,unlocked_achievements,created_at,updated_at,last_active)
 on public.users to authenticated;
create function public.adk_update_profile(p_name text)
returns text language plpgsql security invoker set search_path='' as $$
declare uid uuid:=auth.uid(); begin
 if uid is null or length(trim(p_name)) not between 1 and 80 then raise exception 'Invalid name'; end if;
 update public.users set display_name=trim(p_name) where id=uid;
 if not found then raise exception 'Account not found'; end if;
 insert into public.user_profiles(user_id,display_name) values(uid,trim(p_name)) on conflict(user_id) do update set display_name=excluded.display_name;
 return trim(p_name);
end $$;
revoke all on function public.adk_update_profile(text) from public,anon,authenticated;
grant execute on function public.adk_update_profile(text) to authenticated;

create function public.adk_usage_summary(p_user uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare p public.adk_plans; n bigint; tok bigint; begin
 select pl.* into p from public.adk_entitlements e join public.adk_plans pl on pl.id=e.plan_id where e.user_id=p_user and (e.expires_at is null or e.expires_at>now()) and pl.enabled;
 if not found then select * into p from public.adk_plans where enabled and is_default; end if;
 select count(*),coalesce(sum(coalesce(input_tokens+output_tokens,reserved_tokens)),0) into n,tok from public.adk_executions where user_id=p_user and created_at>=date_trunc('month',now() at time zone 'UTC') at time zone 'UTC';
 return jsonb_build_object('plan_id',p.id,'plan_name',p.name,'monthly_executions',p.monthly_executions,'monthly_tokens',p.monthly_tokens,'used_executions',n,'accounted_tokens',tok);
end $$;
revoke all on function public.adk_usage_summary(uuid) from public,anon,authenticated;
grant execute on function public.adk_usage_summary(uuid) to service_role;
