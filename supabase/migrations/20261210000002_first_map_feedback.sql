begin;

-- Keep voluntary answers separate from public Community feedback.
-- The account key is only for deduplication; account deletion removes the row.
create table public.first_map_feedback (
  user_id uuid primary key references auth.users(id) on delete cascade,
  context text check (context in ('explore', 'branch', 'quiz')),
  answer text not null check (answer in ('easy', 'somewhat', 'difficult', 'skip')),
  check ((answer = 'skip') = (context is null))
);

alter table public.first_map_feedback enable row level security;
revoke all on public.first_map_feedback from public, anon, authenticated, service_role;
grant select, insert on public.first_map_feedback to service_role;

create view public.first_map_feedback_totals with (security_invoker = true) as
  select context, answer, count(*)::int as total
  from public.first_map_feedback
  where answer <> 'skip'
  group by context, answer;

revoke all on public.first_map_feedback_totals from public, anon, authenticated, service_role;
grant select on public.first_map_feedback_totals to service_role;

commit;
