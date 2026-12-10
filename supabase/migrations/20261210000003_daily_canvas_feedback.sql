begin;

create table public.canvas_feedback_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  opted_out boolean not null default false,
  shown_at timestamptz,
  prompt_id uuid,
  first_map boolean not null default false
);

create table public.canvas_feedback_answers (
  user_id uuid not null references auth.users(id) on delete cascade,
  prompt_id uuid not null,
  first_map boolean not null,
  context text not null check (context in ('explore', 'branch', 'quiz')),
  answer text not null check (answer in ('easy', 'somewhat', 'difficult')),
  primary key (user_id, prompt_id)
);

alter table public.canvas_feedback_preferences enable row level security;
alter table public.canvas_feedback_answers enable row level security;
revoke all on public.canvas_feedback_preferences, public.canvas_feedback_answers from public, anon, authenticated, service_role;
grant select, insert, update on public.canvas_feedback_preferences to service_role;
grant select, insert on public.canvas_feedback_answers to service_role;

create function public.claim_canvas_feedback(p_user uuid, p_first_map boolean)
returns uuid language sql security invoker set search_path = '' as $$
  insert into public.canvas_feedback_preferences as prefs (user_id, shown_at, prompt_id, first_map)
  values (p_user, pg_catalog.now(), pg_catalog.gen_random_uuid(), p_first_map)
  on conflict (user_id) do update
  set shown_at = excluded.shown_at, prompt_id = excluded.prompt_id, first_map = excluded.first_map
  where not prefs.opted_out
    and (prefs.shown_at is null or prefs.shown_at <= excluded.shown_at - interval '24 hours')
  returning prompt_id;
$$;

create function public.record_canvas_feedback(p_user uuid, p_prompt uuid, p_context text, p_answer text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  v_first_map boolean;
begin
  select first_map into v_first_map from public.canvas_feedback_preferences
  where user_id = p_user and prompt_id = p_prompt and not opted_out
    and shown_at > pg_catalog.now() - interval '24 hours'
  for update;
  if not found then return false; end if;
  insert into public.canvas_feedback_answers (user_id, prompt_id, first_map, context, answer)
  values (p_user, p_prompt, v_first_map, p_context, p_answer)
  on conflict (user_id, prompt_id) do nothing;
  return true;
end;
$$;

revoke execute on function public.claim_canvas_feedback(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.record_canvas_feedback(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.claim_canvas_feedback(uuid, boolean) to service_role;
grant execute on function public.record_canvas_feedback(uuid, uuid, text, text) to service_role;

create view public.canvas_feedback_totals with (security_invoker = true) as
  select first_map, context, answer, count(*)::int total
  from (
    select first_map, context, answer from public.canvas_feedback_answers
    union all
    select true, context, answer from public.first_map_feedback where answer <> 'skip'
  ) responses
  group by first_map, context, answer;

revoke all on public.canvas_feedback_totals from public, anon, authenticated, service_role;
grant select on public.canvas_feedback_totals to service_role;

commit;
