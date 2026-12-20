-- Keep guest generation capped across all server instances, including concurrent first requests.
create or replace function public.reserve_guest_map_slot(p_ip inet)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_key text := 'ghost:ghost-' || host(p_ip);
  v_count integer;
begin
  if p_ip is null then
    return jsonb_build_object('allowed', false, 'remaining', 0);
  end if;

  -- Reuse the existing quota table and guest keys so an active window keeps its count.
  insert into public.rate_limits as limits (key, count, reset_at)
  values (v_key, 1, v_now + interval '24 hours')
  on conflict (key) do update
    set count = case when limits.reset_at <= v_now then 1 else limits.count + 1 end,
        reset_at = case when limits.reset_at <= v_now then excluded.reset_at else limits.reset_at end
    where limits.reset_at <= v_now or limits.count < 4
  returning limits.count into v_count;

  return jsonb_build_object(
    'allowed', v_count is not null,
    'remaining', case when v_count is null then 0 else 4 - v_count end
  );
end;
$$;

revoke all on function public.reserve_guest_map_slot(inet) from public, anon, authenticated;
grant execute on function public.reserve_guest_map_slot(inet) to service_role;
notify pgrst, 'reload schema';
