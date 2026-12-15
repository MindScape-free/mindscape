insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('mindscape-agent-files','mindscape-agent-files',false,10485760,array['application/pdf','text/plain','image/png','image/jpeg','image/webp'])
on conflict(id) do nothing;
create table public.adk_files (
 id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users on delete cascade,
 thread_id uuid references public.adk_threads on delete set null,path text not null unique,
 name text not null,mime_type text not null,size_bytes integer not null check(size_bytes between 1 and 10485760),
 status text not null check(status in ('pending','ready')),created_at timestamptz not null default now()
);
create index adk_files_owner on public.adk_files(user_id,created_at desc);
alter table public.adk_files enable row level security;
revoke all on public.adk_files from public,anon,authenticated;
grant all on public.adk_files to service_role;
grant select on public.adk_files to authenticated;
create policy adk_files_owner on public.adk_files for select to authenticated using (user_id=(select auth.uid()));
-- Storage objects are private. No direct authenticated write policy is granted;
-- the backend verifies owner, bounds uploads, and issues time-limited URLs.
create function public.adk_reserve_file(p_user uuid,p_id uuid,p_thread uuid,p_path text,p_name text,p_mime text,p_size integer)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,0));
 if p_thread is not null and not exists(select 1 from public.adk_threads where id=p_thread and user_id=p_user) then return false; end if;
 if (select coalesce(sum(size_bytes),0) from public.adk_files where user_id=p_user)+p_size>52428800 then return false; end if;
 if (select count(*) from public.adk_files where user_id=p_user)>=100 then return false; end if;
 insert into public.adk_files(id,user_id,thread_id,path,name,mime_type,size_bytes,status) values(p_id,p_user,p_thread,p_path,p_name,p_mime,p_size,'pending');
 return true;
end $$;
revoke all on function public.adk_reserve_file(uuid,uuid,uuid,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.adk_reserve_file(uuid,uuid,uuid,text,text,text,integer) to service_role;
