-- Store exact first sign-ins going forward without rewriting existing users.
create table public.admin_user_first_sign_ins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  signed_in_at timestamptz not null
);
alter table public.admin_user_first_sign_ins enable row level security;
revoke all on public.admin_user_first_sign_ins from public, anon, authenticated, service_role;

create function public.record_admin_user_first_sign_in()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.last_sign_in_at is null or new.is_anonymous is true then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.last_sign_in_at is not null then
      return new;
    end if;
  end if;
  insert into public.admin_user_first_sign_ins (user_id, signed_in_at)
  values (new.id, new.last_sign_in_at)
  on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke all on function public.record_admin_user_first_sign_in() from public, anon, authenticated, service_role;

create trigger record_admin_user_first_sign_in
after insert or update of last_sign_in_at on auth.users
for each row execute function public.record_admin_user_first_sign_in();

-- Legacy sessions can be pruned. Return the earliest evidence separately;
-- it is not automatically the first login. Do not expose tokens or user records.
create function public.get_admin_user_login_dates(p_user_id uuid)
returns table (
  account_created_at timestamptz,
  first_sign_in_at timestamptz,
  earliest_recorded_sign_in_at timestamptz,
  last_sign_in_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select u.created_at, f.signed_in_at,
         least(u.last_sign_in_at, (
           select min(s.created_at)
           from auth.sessions as s
           where s.user_id = u.id and s.created_at >= u.created_at
         )),
         u.last_sign_in_at
  from auth.users as u
  left join public.admin_user_first_sign_ins as f on f.user_id = u.id
  where u.id = p_user_id and u.is_anonymous is not true;
$$;
revoke all on function public.get_admin_user_login_dates(uuid) from public, anon, authenticated;
grant execute on function public.get_admin_user_login_dates(uuid) to service_role;
