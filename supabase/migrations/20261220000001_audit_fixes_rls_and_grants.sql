-- Audit remediation migration (2026-12-20):
-- - P2-3: Drop legacy permissive concepts INSERT policy ("Users can insert concepts")
-- - P2-4: Grant authenticated UPDATE on public.user_profiles(display_name)
-- - P3-4: Harden public.increment_fork_count(uuid) with search_path + visibility/ownership check
-- - P3-7: Restrict public.recompute_all_user_profiles() to service_role only

-- P2-3: Drop legacy permissive concept insert policy (OR-ed with strict policy)
drop policy if exists "Users can insert concepts" on public.concepts;

-- P2-4: Include display_name in authenticated update column grant on user_profiles
grant update (display_name) on public.user_profiles to authenticated;

-- P3-7: Restrict recompute_all_user_profiles() execute privileges to service_role
revoke all on function public.recompute_all_user_profiles() from public, anon, authenticated;
grant execute on function public.recompute_all_user_profiles() to service_role;

-- P3-4: Harden increment_fork_count with explicit search_path and row authorization
create or replace function public.increment_fork_count(map_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  update public.mindmaps
  set fork_count = coalesce(fork_count, 0) + 1
  where id = map_id
    and (is_public = true or user_id = auth.uid());
end;
$$;

revoke all on function public.increment_fork_count(uuid) from public, anon;
grant execute on function public.increment_fork_count(uuid) to authenticated, service_role;
