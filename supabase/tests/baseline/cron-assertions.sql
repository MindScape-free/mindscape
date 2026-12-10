do $$
begin
  if (select count(*) from cron.job where active and jobname in (
    'recompute-active-user-profiles',
    'recompute-platform-stats',
    'recompute-all-user-profiles'
  )) <> 3 then
    raise exception 'Expected all three statistics jobs to be registered and active';
  end if;
end;
$$;
