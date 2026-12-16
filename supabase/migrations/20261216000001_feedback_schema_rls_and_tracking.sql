-- Align feedback table schema with submitFeedbackAction, make tracking_id
-- allocation atomic, and restrict PII columns from public REST reads.

-- 1. Add missing columns to public.feedback (B-37)
alter table public.feedback
  add column if not exists title text,
  add column if not exists description text,
  add column if not exists affected_area text,
  add column if not exists user_email text,
  add column if not exists user_id uuid references auth.users(id) on delete set null,
  add column if not exists user_name text,
  add column if not exists attachments jsonb default '[]'::jsonb,
  add column if not exists admin_activity_logs jsonb default '[]'::jsonb;

-- Backfill legacy message rows if any exist
update public.feedback
set
  description = coalesce(description, message),
  title = coalesce(title, left(message, 120))
where message is not null
  and (description is null or title is null);

create unique index if not exists idx_feedback_tracking_id_unique
  on public.feedback (tracking_id)
  where tracking_id is not null;

-- 2. Atomic tracking counter increment (B-06)
create or replace function public.next_feedback_counter(p_counter_id text)
returns int
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_next int;
begin
  insert into public.feedback_counters (id, last_number, last_updated)
  values (p_counter_id, 1, now())
  on conflict (id) do update
    set last_number = coalesce(public.feedback_counters.last_number, 0) + 1,
        last_updated = now()
  returning last_number into v_next;

  return v_next;
end;
$$;

revoke all on function public.next_feedback_counter(text) from public, anon, authenticated;
grant execute on function public.next_feedback_counter(text) to service_role;

-- 3. Restrict direct feedback table reads to admins and expose a safe public RPC (B-01)
drop policy if exists "Anyone can read feedback" on public.feedback;
drop policy if exists "Admins can read feedback" on public.feedback;

create policy "Admins can read feedback"
  on public.feedback for select
  to authenticated
  using (public.is_admin());

create or replace function public.get_public_feedback(p_limit int default 50)
returns table (
  id uuid,
  type text,
  status text,
  priority text,
  tracking_id text,
  title text,
  description text,
  affected_area text,
  upvotes int,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select
    f.id,
    f.type,
    f.status,
    f.priority,
    f.tracking_id,
    coalesce(f.title, left(f.message, 120), '') as title,
    coalesce(f.description, f.message, '') as description,
    f.affected_area,
    coalesce(f.upvotes, 0) as upvotes,
    f.created_at,
    f.updated_at
  from public.feedback f
  order by f.created_at desc
  limit greatest(1, least(coalesce(p_limit, 50), 100));
$$;

revoke all on function public.get_public_feedback(int) from public;
grant execute on function public.get_public_feedback(int) to anon, authenticated;
