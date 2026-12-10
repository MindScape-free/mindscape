-- Store only reason totals, never a departure record tied to a user or email.
create table if not exists public.account_exit_feedback_counts (
  reason text primary key check (reason in (
    'no_longer_needed', 'hard_to_use', 'map_quality', 'technical_issues',
    'missing_features', 'switched_tool', 'privacy', 'other', 'prefer_not_to_say'
  )),
  total bigint not null default 0 check (total >= 0)
);
alter table public.account_exit_feedback_counts enable row level security;
revoke all on table public.account_exit_feedback_counts from public, anon, authenticated;
grant select on table public.account_exit_feedback_counts to service_role;

-- Atomic across app data, Auth and the anonymous feedback counter.
-- Exposed only to the server role; the server action supplies its verified session user.
create or replace function public.delete_account_and_record_exit(p_account_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owned_maps uuid[];
begin
  if p_reason is null or p_reason not in (
    'no_longer_needed', 'hard_to_use', 'map_quality', 'technical_issues',
    'missing_features', 'switched_tool', 'privacy', 'other', 'prefer_not_to_say'
  ) then
    raise exception 'Invalid account exit reason';
  end if;

  -- Serialize concurrent deletion attempts and record a reason only once.
  perform 1 from auth.users where id = p_account_id for update;
  if not found then return false; end if;

  -- Do not remove Storage metadata directly; objects must be handled by the Storage API.
  if exists (select 1 from storage.objects where owner_id = p_account_id::text) then
    raise exception 'This account owns Storage objects that must be cleared before deletion';
  end if;

  select coalesce(array_agg(id), array[]::uuid[]) into v_owned_maps
    from public.mindmaps where user_id = p_account_id;

  delete from public.chat_sessions where user_id = p_account_id;
  delete from public.review_schedules where user_id = p_account_id;
  delete from public.user_mastery where user_id = p_account_id;
  delete from public.learning_events where user_id = p_account_id;
  delete from public.map_concepts where user_id = p_account_id;
  delete from public.map_sources where user_id = p_account_id;

  -- Remove original publications and share links, not independent copies owned by others.
  delete from public.public_mindmaps where original_author_id = p_account_id;
  delete from public.shared_mindmaps where original_author_id = p_account_id;
  update public.mindmaps set parent_map_id = null
    where user_id is distinct from p_account_id and parent_map_id = any(v_owned_maps);
  delete from public.mindmaps where user_id = p_account_id;

  delete from public.ai_calls where user_id = p_account_id;
  delete from public.analytics_events where user_id = p_account_id;
  delete from public.user_settings where user_id = p_account_id;
  delete from public.user_profiles where user_id = p_account_id;
  -- Delete after the map trigger has finished writing deletion events.
  delete from public.user_events where user_id = p_account_id;
  delete from public.admin_activity_log
    where performed_by::text = p_account_id::text
       or (target_type = 'user' and target_id = p_account_id::text)
       or (target_type = 'mindmap' and target_id = any(v_owned_maps::text[]));
  delete from public.users where id = p_account_id;
  delete from auth.users where id = p_account_id;
  if not found then raise exception 'Auth account deletion was not confirmed'; end if;

  insert into public.account_exit_feedback_counts as counts(reason, total)
    values (p_reason, 1)
    on conflict (reason) do update set total = counts.total + 1;
  return true;
end;
$$;

revoke all on function public.delete_account_and_record_exit(uuid, text) from public, anon, authenticated;
grant execute on function public.delete_account_and_record_exit(uuid, text) to service_role;
